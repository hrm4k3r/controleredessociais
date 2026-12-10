/** Formato do retrato semanal do Google Analytics (GA4) e as contas puras sobre ele (sem acesso à rede). */
export type GaTotals = { activeUsers: number; newUsers: number; sessions: number; engagedSessions: number; engagementRate: number; screenPageViews: number; averageSessionDuration: number; bounceRate: number; eventCount: number };
export type GaItem = { name: string; sessions: number; users: number; engagementRate?: number };
export type GaData = {
  period: { start: string; end: string }; prevPeriod: { start: string; end: string };
  totals: GaTotals | null; prev: GaTotals | null; keyEvents: number | null;
  daily: { date: string; sessions: number; users: number; views: number }[];
  hourly: { hour: number; sessions: number; users: number }[];
  devices: GaItem[]; channels: GaItem[]; sources: GaItem[]; landing: GaItem[]; countries: GaItem[]; cities: GaItem[]; os: GaItem[]; browsers: GaItem[]; userType: GaItem[];
  pages: { name: string; views: number; users: number; avgSeconds: number }[];
  events: { name: string; count: number; users: number }[];
};
export type Row = { d: string[]; m: number[] };

/** Converte um relatório da Data API em linhas { dimensões, métricas numéricas }. */
export function parseReport(r?: { rows?: { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }[] }): Row[] {
  return (r?.rows ?? []).map((x) => ({ d: (x.dimensionValues ?? []).map((v) => v.value), m: (x.metricValues ?? []).map((v) => Number(v.value) || 0) }));
}

const DATACENTER_CITIES = ["Boardman", "Ashburn", "The Dalles", "Council Bluffs", "Moses Lake", "Singapore"];
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const pctOf = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

/** Leituras prontas para decidir mudanças: horário e dia de pico, peso do celular, origem principal, páginas de entrada. */
export function insightsOf(d: GaData): string[] {
  const out: string[] = [];
  const total = d.totals?.sessions ?? 0;
  if (!total) return ["Sem visitas no período."];
  const hours = [...d.hourly].sort((a, b) => b.sessions - a.sessions);
  if (hours[0]?.sessions) out.push(`Horário de pico: ${String(hours[0].hour).padStart(2, "0")}h${hours[1]?.sessions ? ` e ${String(hours[1].hour).padStart(2, "0")}h` : ""} (${pctOf(hours[0].sessions, total)}% das visitas no primeiro). Publique e anuncie perto desses horários.`);
  const byDow = new Map<number, number>();
  for (const x of d.daily) { const t = Date.parse(`${x.date.slice(0, 4)}-${x.date.slice(4, 6)}-${x.date.slice(6, 8)}T12:00:00Z`); if (!Number.isNaN(t)) byDow.set(new Date(t).getUTCDay(), (byDow.get(new Date(t).getUTCDay()) ?? 0) + x.sessions); }
  const best = [...byDow.entries()].sort((a, b) => b[1] - a[1])[0];
  if (best && best[1] > 0) out.push(`Dia mais forte: ${DIAS[best[0]]} (${pctOf(best[1], total)}% das visitas).`);
  const mobile = d.devices.find((x) => x.name.toLowerCase() === "mobile");
  if (mobile) out.push(`Celular: ${pctOf(mobile.sessions, total)}% das visitas${pctOf(mobile.sessions, total) >= 60 ? ". O site precisa ser pensado primeiro para celular." : "."}`);
  const ch = d.channels[0];
  if (ch) out.push(`Origem principal: ${ch.name} (${pctOf(ch.sessions, total)}% das visitas).`);
  const lp = d.landing[0];
  if (lp) out.push(`Página de entrada mais usada: ${lp.name} (${pctOf(lp.sessions, total)}%${lp.engagementRate != null ? `, engajamento ${Math.round(lp.engagementRate * 100)}%` : ""}).`);
  const t = d.totals;
  const br = d.countries.find((x) => x.name === "Brazil");
  if (d.countries.length) out.push(`Visitas do Brasil: ${br?.sessions ?? 0} de ${total} (${pctOf(br?.sessions ?? 0, total)}%).`);
  const direct = d.channels.find((x) => x.name === "Direct")?.sessions ?? 0;
  const top = d.cities[0]?.name ?? "";
  if (t && ((t.engagementRate < 0.15 && pctOf(direct, total) >= 90) || (pctOf(direct, total) >= 90 && DATACENTER_CITIES.includes(top)))) out.push("Atenção: o padrão (quase tudo direto, engajamento muito baixo, cidades de data center) sugere tráfego de robôs. Não use esses totais para medir o público real; olhe as visitas do Brasil.");
  if (t && t.bounceRate >= 0.7) out.push(`Taxa de rejeição alta (${Math.round(t.bounceRate * 100)}%): vale revisar a página de entrada e a velocidade do site.`);
  return out;
}

/** Variação percentual entre dois valores (null quando não há base). */
export const variation = (cur: number, prev: number | undefined | null): number | null => (prev ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);
