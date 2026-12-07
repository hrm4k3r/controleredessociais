"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/access";
import { isValidISO } from "@/lib/dates";
import { isMonthISO } from "@/lib/monthly";
import { metaConfigured } from "@/lib/meta";
import { collectFacebook, collectInstagram, listMetaPages, metaWindow, type MetaField } from "@/lib/meta-collect";

export type BuscaResult =
  | { ok: true; values: Record<string, Partial<Record<MetaField, number>>>; avisos: string[]; contas: number }
  | { ok: false; error: string };

/** Lê da Meta os números do período e devolve por "cliente|rede". Não grava nada: a pessoa confere e salva o formulário. */
export async function buscarDaMeta(kind: "week" | "month", start: string): Promise<BuscaResult> {
  try {
    const sb = await createClient();
    await requireModule(sb, "social");
    if (!metaConfigured()) return { ok: false, error: "A integração com a Meta não está configurada (META_ACCESS_TOKEN)." };
    if (kind === "week" ? !isValidISO(start) : !isMonthISO(start)) return { ok: false, error: "Período inválido." };
    const { data: accs, error } = await sb.from("accounts").select("client_id,network,meta_id,clients(name)").in("network", ["Instagram", "Facebook"]).not("meta_id", "is", null);
    if (error) return { ok: false, error: error.message.includes("meta_id") ? "Rode a migração 20261208000004_contas_meta.sql no Supabase." : error.message };
    if (!accs?.length) return { ok: false, error: "Nenhuma conta ligada à Meta ainda. Ligue em Cadastros → Ligar contas Meta." };
    const pagesRes = await listMetaPages();
    if (!pagesRes.ok) return { ok: false, error: `A Meta recusou a consulta: ${pagesRes.error}` };
    const pageById = new Map(pagesRes.pages.map((p) => [p.id, p]));
    const win = metaWindow(kind, start);
    const values: Record<string, Partial<Record<MetaField, number>>> = {};
    const avisos: string[] = [];
    await Promise.all(accs.map(async (a) => {
      const cl = Array.isArray(a.clients) ? a.clients[0] : a.clients;
      const label = `${(cl as { name?: string } | null)?.name ?? "Cliente"} · ${a.network}`;
      const page = a.network === "Facebook" ? pageById.get(a.meta_id as string) : undefined;
      if (a.network === "Facebook" && !page) { avisos.push(`${label}: Página não encontrada entre as liberadas ao token`); return; }
      const r = a.network === "Instagram" ? await collectInstagram(a.meta_id as string, win) : await collectFacebook(page!, win, kind);
      values[`${a.client_id}|${a.network}`] = r.values;
      for (const n of r.notes) avisos.push(`${label}: ${n}`);
    }));
    return { ok: true, values, avisos: avisos.sort(), contas: accs.length };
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
