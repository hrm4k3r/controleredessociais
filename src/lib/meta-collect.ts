import "server-only";
import { addDays, monthEnd } from "./dates";
import { graph, metricValue } from "./meta";

export type MetaField = "followers" | "views" | "reach" | "interactions" | "clicks" | "calls" | "directions" | "website_clicks" | "chat_clicks" | "bookings";
export type MetaNumbers = { values: Partial<Record<MetaField, number>>; notes: string[] };
export type Window = { since: number; until: number; days: number; start: string; end: string };

/** Meia-noite em São Paulo (UTC-3) como segundos Unix. */
const sp = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00-03:00`) / 1000);

/** Janela da busca: semana (segunda a domingo) ou mês fechado. `until` é o início do dia seguinte ao último dia. */
export function metaWindow(kind: "week" | "month", start: string): Window {
  const end = kind === "week" ? addDays(start, 6) : monthEnd(start);
  const next = addDays(end, 1);
  return { since: sp(start), until: sp(next), days: Math.round((sp(next) - sp(start)) / 86400), start, end };
}

type Insight = { name: string; values?: { value: unknown; end_time?: string }[]; total_value?: { value: unknown } };
const lastValue = (it?: Insight): number | null => {
  const v = it?.values?.at(-1)?.value;
  return typeof v === "number" ? v : null;
};
const sumValues = (it?: Insight) => (it ? metricValue(it) : null);

/** Ativos que o token enxerga: Páginas (com o token da Página) e o Instagram profissional ligado a cada uma. */
export type MetaPage = { id: string; name: string; access_token?: string; instagram_business_account?: { id: string; username?: string } };
export async function listMetaPages(): Promise<{ ok: true; pages: MetaPage[] } | { ok: false; error: string }> {
  const r = await graph<{ data: MetaPage[] }>("me/accounts", { fields: "id,name,access_token,instagram_business_account{id,username}", limit: 200 });
  return r.ok ? { ok: true, pages: r.data.data ?? [] } : { ok: false, error: r.error };
}

/** Instagram: seguidores atuais + alcance, visualizações, interações e cliques (visitas ao perfil + toques nos links) da janela. */
export async function collectInstagram(igId: string, win: Window): Promise<MetaNumbers> {
  const values: MetaNumbers["values"] = {};
  const notes: string[] = [];
  const info = await graph<{ followers_count?: number }>(igId, { fields: "followers_count" });
  if (info.ok && typeof info.data.followers_count === "number") values.followers = info.data.followers_count;
  else notes.push(`seguidores: ${info.ok ? "sem dado" : info.error}`);

  // O Instagram limita a janela a 30 dias: em meses de 31 dias tenta o mês todo e, se recusar, usa os 30 primeiros dias.
  const metric = async (name: string): Promise<number | null> => {
    const ask = async (until: number) => graph<{ data: Insight[] }>(`${igId}/insights`, { metric: name, metric_type: "total_value", period: "day", since: win.since, until });
    let r = await ask(win.until);
    if (!r.ok && win.days > 30) { r = await ask(win.since + 30 * 86400); if (r.ok) notes.push(`${name}: janela limitada a 30 dias (o último dia do mês ficou de fora)`); }
    if (!r.ok) { notes.push(`${name}: ${r.error}`); return null; }
    return r.data.data?.[0] ? sumValues(r.data.data[0]) : null;
  };
  const [reach, views, inter, pv, taps] = await Promise.all([metric("reach"), metric("views"), metric("total_interactions"), metric("profile_views"), metric("profile_links_taps")]);
  if (reach != null) values.reach = reach;
  if (views != null) values.views = views;
  if (inter != null) values.interactions = inter;
  if (pv != null && taps != null) values.clicks = pv + taps;
  else notes.push("cliques/visitas não preenchido (faltou visitas ao perfil ou toques nos links)");
  return { values, notes };
}

/** Facebook: seguidores da Página + visualizações, alcance, interações e visitas da janela (usa o token da própria Página). */
export async function collectFacebook(page: Pick<MetaPage, "id" | "access_token">, win: Window, kind: "week" | "month"): Promise<MetaNumbers> {
  const values: MetaNumbers["values"] = {};
  const notes: string[] = [];
  const tk = page.access_token;
  if (!tk) return { values, notes: ["sem token da Página (a Página não está atribuída ao usuário do sistema)"] };
  const info = await graph<{ followers_count?: number; fan_count?: number }>(page.id, { fields: "followers_count,fan_count" }, tk);
  const f = info.ok ? info.data.followers_count ?? info.data.fan_count : undefined;
  if (typeof f === "number") values.followers = f; else notes.push(`seguidores: ${info.ok ? "sem dado" : info.error}`);

  const sum = async (name: string): Promise<number | null> => {
    const r = await graph<{ data: Insight[] }>(`${page.id}/insights`, { metric: name, period: "day", since: win.since, until: win.until }, tk);
    if (!r.ok) { notes.push(`${name}: ${r.error}`); return null; }
    return r.data.data?.[0] ? sumValues(r.data.data[0]) : null;
  };
  // Alcance (pessoas únicas) não pode ser somado por dia: usa a janela de 7 dias (semana) ou 28 dias (mês, aproximado).
  const unique = async (): Promise<number | null> => {
    const period = kind === "week" ? "week" : "days_28";
    const r = await graph<{ data: Insight[] }>(`${page.id}/insights`, { metric: "page_total_media_view_unique", period, since: win.until - 3 * 86400, until: win.until }, tk);
    if (!r.ok) { notes.push(`page_total_media_view_unique: ${r.error}`); return null; }
    if (kind === "month") notes.push("alcance do Facebook: últimos 28 dias do mês (a Meta não entrega o mês exato); confira com o painel");
    return lastValue(r.data.data?.[0]);
  };
  const [views, reach, inter, visits] = await Promise.all([sum("page_media_view"), unique(), sum("page_post_engagements"), sum("page_views_total")]);
  if (views != null) values.views = views;
  if (reach != null) values.reach = reach;
  if (inter != null) values.interactions = inter;
  if (visits != null) values.clicks = visits;
  return { values, notes };
}
