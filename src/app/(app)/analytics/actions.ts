"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireModule } from "@/lib/access";
import { isValidISO, weekEnd, weekStart } from "@/lib/dates";
import { collectGa, gaToken } from "@/lib/ga";

/** Busca no Google Analytics o retrato da semana (de um cliente ou de todos os que têm propriedade ligada) e guarda. */
export async function buscarAnalytics(fd: FormData) {
  const sb = await createClient();
  const access = await requireModule(sb, "social");
  const week = String(fd.get("week") ?? "");
  const only = String(fd.get("client_id") ?? "");
  const back = (q: string) => redirect(`/analytics?semana=${isValidISO(week) ? weekStart(week) : ""}${only ? `&cliente=${only}` : ""}&${q}`);
  if (!isValidISO(week) || !access.orgId) back("erro=periodo");
  const start = weekStart(week), end = weekEnd(start);
  const admin = createAdminClient();
  const { data: conn } = await admin.from("ga_connections").select("organization_id,access_token,refresh_token,expires_at").eq("organization_id", access.orgId!).maybeSingle();
  if (!conn) back("erro=semconexao");
  const tk = await gaToken(admin, conn as { organization_id: string; access_token: string; refresh_token: string; expires_at: string | null });
  if (!tk.ok) back(`erro=token&detalhe=${encodeURIComponent(tk.error.slice(0, 160))}`);
  let q = admin.from("ga_properties").select("client_id,property_id").eq("organization_id", access.orgId!);
  if (only) q = q.eq("client_id", only);
  const { data: props } = await q;
  if (!props?.length) back("erro=semcliente");
  const problems: string[] = [];
  let done = 0;
  await Promise.all((props ?? []).map(async (p) => {
    const r = await collectGa((tk as { token: string }).token, p.property_id as string, start, end);
    if (!r.data.totals) { problems.push(r.notes[0] ?? "sem dados"); return; }
    const { error } = await admin.from("ga_snapshots").upsert({ organization_id: access.orgId, client_id: p.client_id, period_start: start, period_end: end, data: r.data, collected_at: new Date().toISOString() }, { onConflict: "client_id,period_start" });
    if (error) problems.push(error.message); else done++;
  }));
  revalidatePath("/analytics");
  back(problems.length ? `ok=${done}&aviso=${encodeURIComponent(problems[0].slice(0, 160))}` : `ok=${done}`);
}

/** Salva a propriedade GA4 de cada cliente (vazio = desligar). A mesma propriedade não pode ficar em dois clientes. */
export async function saveGaLinks(fd: FormData) {
  const sb = await createClient();
  const access = await requireModule(sb, "social");
  const admin = createAdminClient();
  const entries = [...fd.entries()].filter(([k]) => k.startsWith("ga|")).map(([k, v]) => ({ client: k.slice(3), prop: String(v).trim() }));
  const seen = new Map<string, string>();
  const { data: cls } = await sb.from("clients").select("id,name").in("id", entries.map((e) => e.client));
  const nameOf = new Map((cls ?? []).map((c) => [c.id as string, c.name as string]));
  for (const e of entries) {
    if (!e.prop) continue;
    if (!/^\d{5,15}$/.test(e.prop)) continue;
    const antes = seen.get(e.prop);
    if (antes) redirect(`/meta?gadup=${encodeURIComponent(`${antes} e ${nameOf.get(e.client) ?? "outro cliente"}`)}`);
    seen.set(e.prop, nameOf.get(e.client) ?? "cliente");
  }
  for (const e of entries) {
    if (!nameOf.has(e.client)) continue;
    if (!e.prop) { await admin.from("ga_properties").delete().eq("client_id", e.client).eq("organization_id", access.orgId!); continue; }
    if (!/^\d{5,15}$/.test(e.prop)) continue;
    const { error } = await admin.from("ga_properties").upsert({ organization_id: access.orgId, client_id: e.client, property_id: e.prop }, { onConflict: "client_id" });
    if (error) throw new Error(error.message);
  }
  revalidatePath("/", "layout");
  redirect("/meta?ok=1");
}

export async function desconectarGa() {
  const sb = await createClient();
  const access = await requireModule(sb, "social");
  const { error } = await createAdminClient().from("ga_connections").delete().eq("organization_id", access.orgId!);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
  redirect("/meta?ok=1");
}
