import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { collectGa, gaToken } from "./ga";
import { weekEnd } from "./dates";

/** Coleta e guarda o retrato da semana `start` de todas as propriedades GA4 ligadas (todas as organizações). Cada cliente falha sozinho. */
export async function collectAllGa(admin: SupabaseClient, start: string): Promise<{ week: string; clientes: number; ok: number; problemas: string[] }> {
  const problems: string[] = [];
  let ok = 0, total = 0;
  const { data: conns } = await admin.from("ga_connections").select("organization_id,access_token,refresh_token,expires_at");
  for (const conn of conns ?? []) {
    const org = conn.organization_id as string;
    const tk = await gaToken(admin, conn as { organization_id: string; access_token: string; refresh_token: string; expires_at: string | null });
    if (!tk.ok) { problems.push(tk.error); continue; }
    const { data: props } = await admin.from("ga_properties").select("client_id,property_id").eq("organization_id", org);
    await Promise.all((props ?? []).map(async (p) => {
      total++;
      const r = await collectGa(tk.token, p.property_id as string, start, weekEnd(start));
      if (!r.data.totals) { problems.push(r.notes[0] ?? "sem dados"); return; }
      const { error } = await admin.from("ga_snapshots").upsert({ organization_id: org, client_id: p.client_id, period_start: start, period_end: weekEnd(start), data: r.data, collected_at: new Date().toISOString() }, { onConflict: "client_id,period_start" });
      if (error) problems.push(error.message); else ok++;
    }));
  }
  return { week: start, clientes: total, ok, problemas: problems.slice(0, 5) };
}
