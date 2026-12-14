import type { SupabaseClient } from "@supabase/supabase-js";
import { loadMonthly, reportOf } from "./monthly-data";
import { loadDataset } from "./data";
import { deliveriesOf, type Deliveries, type MonthlyReport } from "./monthly";

export type PlanContext = { report: MonthlyReport; deliveries: Deliveries | null; weeklyGoal: number; networks: string[] };

/** Reúne os números do mês do cliente para pedir o plano. Lança erro legível se não houver dados. */
export async function loadPlanContext(sb: SupabaseClient, clientId: string, month: string): Promise<PlanContext> {
  const d = await loadMonthly(sb, clientId);
  if (!d) throw new Error("Rode a migração do fechamento mensal.");
  const report = reportOf(d, clientId, month);
  if (!report) throw new Error("Cliente não encontrado.");
  if (!report.items.some((i) => i.has)) throw new Error("Este mês ainda não tem números lançados. Lance em Fechamento mensal e volte aqui.");
  const ds = await loadDataset(sb, clientId).catch(() => null);
  const c = ds?.clients[0];
  const deliveries = ds && c ? deliveriesOf(ds.posts, ds.postNetworks, c.id, month, c.weekly_goal, ds.results) : null;
  return { report, deliveries, weeklyGoal: c?.weekly_goal ?? 3, networks: report.items.map((i) => i.network) };
}
