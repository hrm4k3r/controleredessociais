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
import { collectGmn, gmnConfigured, gmnToken } from "@/lib/gmn";
import { collectYoutube, validToken as ytToken, youtubeConfigured } from "@/lib/youtube";
import { collectFacebook, collectInstagram, listMetaPages, metaWindow, type MetaField } from "@/lib/meta-collect";

/** Valores que aparecem mais de uma vez (a mesma conta ligada a dois clientes). */
const dupKeys = (vals: (string | null)[]) => { const seen = new Set<string>(), dup = new Set<string>(); for (const v of vals) { if (!v) continue; if (seen.has(v)) dup.add(v); seen.add(v); } return dup; };

export type BuscaResult =
  | { ok: true; values: Record<string, Partial<Record<MetaField, number>>>; avisos: string[]; contas: number }
  | { ok: false; error: string };

/** Lê da Meta os números do período e devolve por "cliente|rede". Não grava nada: a pessoa confere e salva o formulário. */
export async function buscarDaMeta(kind: "week" | "month", start: string): Promise<BuscaResult> {
  try {
    const sb = await createClient();
    await requireModule(sb, "social");
    const useMeta = metaConfigured(), usePin = pinterestConfigured(), useYt = youtubeConfigured(), useGmn = gmnConfigured() && kind === "month";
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
          const dupM = dupKeys(accs.map((a) => `${a.network}|${a.meta_id}`));
          for (const a of accs) jobs.push((async () => {
            const label = `${nameOf(a)} · ${a.network}`;
            if (dupM.has(`${a.network}|${a.meta_id}`)) { avisos.push(`${label}: a mesma conta da Meta está ligada a mais de um cliente; corrija em Ligar contas (números não preenchidos)`); return; }
            contas++;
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
      const { data: conns } = ids.length ? await admin.from("pinterest_connections").select("account_id,username,access_token,refresh_token,expires_at").in("account_id", ids) : { data: [] };
      const byAcc = new Map((conns ?? []).map((c) => [c.account_id as string, c]));
      const dupU = dupKeys((conns ?? []).map((c) => c.username as string | null));
      for (const p of pins ?? []) {
        const c = byAcc.get(p.id as string);
        if (!c) continue;
        if (c.username && dupU.has(c.username as string)) { avisos.push(`${nameOf(p)} · Pinterest: a conta @${c.username} está ligada a mais de um cliente; reconecte com o login certo (números não preenchidos)`); continue; }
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
      const { data: conns } = ids.length ? await admin.from("youtube_connections").select("account_id,channel_id,access_token,refresh_token,expires_at").in("account_id", ids) : { data: [] };
      const byAcc = new Map((conns ?? []).map((c) => [c.account_id as string, c]));
      const dupC = dupKeys((conns ?? []).map((c) => c.channel_id as string | null));
      for (const p of yts ?? []) {
        const c = byAcc.get(p.id as string);
        if (!c) continue;
        if (c.channel_id && dupC.has(c.channel_id as string)) { avisos.push(`${nameOf(p)} · YouTube: o mesmo canal está ligado a mais de um cliente; reconecte com o login que administra o canal dele (números não preenchidos)`); continue; }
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
    if (useGmn) {
      const admin = createAdminClient();
      const { data: gs } = await sb.from("accounts").select("id,client_id,network,meta_id,clients(name)").eq("network", "Google Meu Negócio").not("meta_id", "is", null);
      const { data: conn } = gs?.length ? await admin.from("gmn_connections").select("organization_id,access_token,refresh_token,expires_at").limit(1).maybeSingle() : { data: null };
      if (gs?.length && !conn) avisos.push("Google Meu Negócio: conecte o login do Google em Ligar contas");
      if (gs?.length && conn) {
        const tk = await gmnToken(admin, conn as { organization_id: string; access_token: string; refresh_token: string; expires_at: string | null });
        const dupG = dupKeys(gs.map((g) => g.meta_id as string));
        for (const g of gs) jobs.push((async () => {
          const label = `${nameOf(g)} · Google Meu Negócio`;
          if (!tk.ok) { avisos.push(`${label}: ${tk.error}`); return; }
          if (dupG.has(g.meta_id as string)) { avisos.push(`${label}: o mesmo local está ligado a mais de um cliente; corrija em Ligar contas (números não preenchidos)`); return; }
          contas++;
          const r = await collectGmn(tk.token, g.meta_id as string, win);
          values[`${g.client_id}|Google Meu Negócio`] = r.values;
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
  // Proteção: a mesma conta da Meta (por rede) não pode ficar ligada a dois clientes.
  const ids = [...fd.entries()].filter(([k]) => k.startsWith("link|")).map(([k]) => k.slice(5));
  const { data: accs } = ids.length ? await sb.from("accounts").select("id,network,clients(name)").in("id", ids) : { data: [] };
  const info = new Map((accs ?? []).map((a) => [a.id as string, a]));
  const seen = new Map<string, string>();
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("link|")) continue;
    const val = String(v).trim();
    const a = info.get(k.slice(5));
    if (!val || !a) continue;
    const key = `${a.network}|${val}`;
    const cl = Array.isArray(a.clients) ? a.clients[0] : a.clients;
    const nome = (cl as { name?: string } | null)?.name ?? "Cliente";
    const antes = seen.get(key);
    if (antes) redirect(`/meta?metadup=${encodeURIComponent(`${antes} e ${nome}`)}&rede=${encodeURIComponent(String(a.network))}`);
    seen.set(key, nome);
  }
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

/** Remove a conexão (YouTube ou Pinterest) de uma conta: apaga as chaves de acesso guardadas. */
export async function desconectarConta(fd: FormData) {
  const sb = await createClient();
  await requireModule(sb, "social");
  const id = String(fd.get("account") ?? "");
  const kind = String(fd.get("kind") ?? "");
  if (kind === "gmn") {
    const a = await requireModule(sb, "social");
    if (a.orgId) { const { error } = await createAdminClient().from("gmn_connections").delete().eq("organization_id", a.orgId); if (error) throw new Error(error.message); }
    revalidatePath("/", "layout");
    redirect("/meta?ok=1");
  }
  const table = kind === "youtube" ? "youtube_connections" : kind === "pinterest" ? "pinterest_connections" : null;
  if (!id || !table) redirect("/meta");
  const { data: acc } = await sb.from("accounts").select("id,organization_id").eq("id", id).maybeSingle();
  if (!acc) redirect("/meta");
  const { error } = await createAdminClient().from(table).delete().eq("account_id", acc.id).eq("organization_id", acc.organization_id);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
  redirect("/meta?ok=1");
}
