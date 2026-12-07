"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/access";
import { isValidISO } from "@/lib/dates";
import { isMonthISO } from "@/lib/monthly";
import { metaConfigured } from "@/lib/meta";
import { createAdminClient } from "@/lib/supabase/admin";
import { collectPinterest, pinterestConfigured, validToken } from "@/lib/pinterest";
import { collectYoutube, validToken as ytToken, youtubeConfigured } from "@/lib/youtube";
import { collectFacebook, collectInstagram, listMetaPages, metaWindow, type MetaField } from "@/lib/meta-collect";

export type BuscaResult =
  | { ok: true; values: Record<string, Partial<Record<MetaField, number>>>; avisos: string[]; contas: number }
  | { ok: false; error: string };

/** Lê da Meta os números do período e devolve por "cliente|rede". Não grava nada: a pessoa confere e salva o formulário. */
export async function buscarDaMeta(kind: "week" | "month", start: string): Promise<BuscaResult> {
  try {
    const sb = await createClient();
    await requireModule(sb, "social");
    const useMeta = metaConfigured(), usePin = pinterestConfigured(), useYt = youtubeConfigured();
    if (!useMeta && !usePin && !useYt) return { ok: false, error: "Nenhuma integração configurada (Meta, Pinterest ou YouTube)." };
    if (kind === "week" ? !isValidISO(start) : !isMonthISO(start)) return { ok: false, error: "Período inválido." };
    const win = metaWindow(kind, start);
    const values: Record<string, Partial<Record<MetaField, number>>> = {};
    const avisos: string[] = [];
    let contas = 0;
    const nameOf = (a: { clients?: unknown }) => { const cl = Array.isArray(a.clients) ? a.clients[0] : a.clients; return (cl as { name?: string } | null)?.name ?? "Cliente"; };
    const jobs: Promise<void>[] = [];

    if (useMeta) {
      const { data: accs, error } = await sb.from("accounts").select("client_id,network,meta_id,clients(name)").in("network", ["Instagram", "Facebook"]).not("meta_id", "is", null);
      if (error) return { ok: false, error: error.message.includes("meta_id") ? "Rode a migração 20261208000004_contas_meta.sql no Supabase." : error.message };
      if (accs?.length) {
        const pagesRes = await listMetaPages();
        if (!pagesRes.ok) avisos.push(`Meta: a consulta foi recusada (${pagesRes.error})`);
        else {
          const pageById = new Map(pagesRes.pages.map((p) => [p.id, p]));
          for (const a of accs) jobs.push((async () => {
            contas++;
            const label = `${nameOf(a)} · ${a.network}`;
            const page = a.network === "Facebook" ? pageById.get(a.meta_id as string) : undefined;
            if (a.network === "Facebook" && !page) { avisos.push(`${label}: Página não encontrada entre as liberadas ao token`); return; }
            const r = a.network === "Instagram" ? await collectInstagram(a.meta_id as string, win) : await collectFacebook(page!, win, kind);
            values[`${a.client_id}|${a.network}`] = r.values;
            for (const n of r.notes) avisos.push(`${label}: ${n}`);
          })());
        }
      }
    }

    if (usePin) {
      const admin = createAdminClient();
      const { data: pins } = await sb.from("accounts").select("id,client_id,network,clients(name)").eq("network", "Pinterest");
      const ids = (pins ?? []).map((p) => p.id as string);
      const { data: conns } = ids.length ? await admin.from("pinterest_connections").select("account_id,access_token,refresh_token,expires_at").in("account_id", ids) : { data: [] };
      const byAcc = new Map((conns ?? []).map((c) => [c.account_id as string, c]));
      for (const p of pins ?? []) {
        const c = byAcc.get(p.id as string);
        if (!c) continue;
        jobs.push((async () => {
          contas++;
          const label = `${nameOf(p)} · Pinterest`;
          const tk = await validToken(admin, c as { account_id: string; access_token: string; refresh_token: string | null; expires_at: string | null });
          if (!tk.ok) { avisos.push(`${label}: ${tk.error}`); return; }
          const r = await collectPinterest(tk.token, win);
          values[`${p.client_id}|Pinterest`] = r.values;
          for (const n of r.notes) avisos.push(`${label}: ${n}`);
        })());
      }
    }
    if (useYt) {
      const admin = createAdminClient();
      const { data: yts } = await sb.from("accounts").select("id,client_id,network,clients(name)").eq("network", "YouTube");
      const ids = (yts ?? []).map((p) => p.id as string);
      const { data: conns } = ids.length ? await admin.from("youtube_connections").select("account_id,access_token,refresh_token,expires_at").in("account_id", ids) : { data: [] };
      const byAcc = new Map((conns ?? []).map((c) => [c.account_id as string, c]));
      for (const p of yts ?? []) {
        const c = byAcc.get(p.id as string);
        if (!c) continue;
        jobs.push((async () => {
          contas++;
          const label = `${nameOf(p)} · YouTube`;
          const tk = await ytToken(admin, c as { account_id: string; access_token: string; refresh_token: string; expires_at: string | null });
          if (!tk.ok) { avisos.push(`${label}: ${tk.error}`); return; }
          const r = await collectYoutube(tk.token, win);
          values[`${p.client_id}|YouTube`] = r.values;
          for (const n of r.notes) avisos.push(`${label}: ${n}`);
        })());
      }
    }
    await Promise.all(jobs);
    if (contas === 0) return { ok: false, error: "Nenhuma conta ligada ainda. Ligue em Cadastros → Ligar contas." };
    return { ok: true, values, avisos: avisos.sort(), contas };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Não foi possível buscar da Meta." };
  }
}

/** Salva a ligação de cada conta (cliente + rede) com o ID do ativo da Meta (vazio = desligar). */
export async function saveMetaLinks(fd: FormData) {
  const sb = await createClient();
  await requireModule(sb, "social");
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("link|")) continue;
    const id = k.slice(5);
    const val = String(v).trim();
    if (val && !/^\d{5,25}$/.test(val)) continue;
    const { error } = await sb.from("accounts").update({ meta_id: val || null }).eq("id", id);
    if (error) throw new Error(error.message);
  }
  revalidatePath("/", "layout");
  redirect("/meta?ok=1");
}
