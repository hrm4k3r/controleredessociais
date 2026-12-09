import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { appUrl } from "./report-data";
import { googleGet, tokenCall, youtubeConfigured } from "./youtube";
import type { MetaNumbers, Window } from "./meta-collect";

export const gmnConfigured = youtubeConfigured; // usa o mesmo cliente OAuth do Google (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)
export const gmnRedirectUri = () => process.env.GMN_REDIRECT_URI || `${appUrl()}/api/gmn/callback`;
export const GMN_SCOPE = "https://www.googleapis.com/auth/business.manage";

export const gmnAuthorizeUrl = (state: string) =>
  `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: gmnRedirectUri(), response_type: "code", scope: GMN_SCOPE, access_type: "offline", prompt: "consent select_account", state })}`;
export const gmnExchangeCode = (code: string) => tokenCall({ grant_type: "authorization_code", code, redirect_uri: gmnRedirectUri() });

type Conn = { organization_id: string; access_token: string; refresh_token: string; expires_at: string | null };
/** Token válido (dura 1 hora): renova quando faltam menos de 5 minutos e grava. */
export async function gmnToken(admin: SupabaseClient, c: Conn): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  if (c.expires_at && Date.parse(c.expires_at) - Date.now() > 300_000) return { ok: true, token: c.access_token };
  const r = await tokenCall({ grant_type: "refresh_token", refresh_token: c.refresh_token });
  if (!r.ok) return { ok: false, error: `o Google recusou renovar o acesso (${r.error}); conecte o Google Meu Negócio de novo` };
  await admin.from("gmn_connections").update({ access_token: r.t.access_token, expires_at: r.t.expires_in ? new Date(Date.now() + r.t.expires_in * 1000).toISOString() : null, updated_at: new Date().toISOString() }).eq("organization_id", c.organization_id);
  return { ok: true, token: r.t.access_token! };
}

export type GmnLocation = { id: string; title: string; account: string };
/** Locais (lojas) que o login administra, em todas as contas do Perfil da Empresa. */
export async function listGmnLocations(token: string): Promise<{ ok: true; locations: GmnLocation[] } | { ok: false; error: string }> {
  const accounts: { name: string; accountName?: string }[] = [];
  let pageToken = "";
  do {
    const r = await googleGet<{ accounts?: { name: string; accountName?: string }[]; nextPageToken?: string }>("https://mybusinessaccountmanagement.googleapis.com/v1/accounts", token, { pageSize: "20", ...(pageToken ? { pageToken } : {}) });
    if (!r.ok) return { ok: false, error: r.error };
    accounts.push(...(r.data.accounts ?? []));
    pageToken = r.data.nextPageToken ?? "";
  } while (pageToken && accounts.length < 200);
  const out: GmnLocation[] = [];
  for (const a of accounts) {
    let pt = "";
    do {
      const r = await googleGet<{ locations?: { name: string; title?: string }[]; nextPageToken?: string }>(`https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations`, token, { readMask: "name,title", pageSize: "100", ...(pt ? { pageToken: pt } : {}) });
      if (!r.ok) return { ok: false, error: r.error };
      for (const l of r.data.locations ?? []) out.push({ id: l.name.replace(/^locations\//, ""), title: l.title ?? l.name, account: a.accountName ?? a.name });
      pt = r.data.nextPageToken ?? "";
    } while (pt && out.length < 2000);
  }
  return { ok: true, locations: out };
}

type Series = { multiDailyMetricTimeSeries?: { dailyMetricTimeSeries?: { dailyMetric?: string; timeSeries?: { datedValues?: { value?: string }[] } }[] }[] };
const IMPRESSIONS = ["BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_MAPS", "BUSINESS_IMPRESSIONS_MOBILE_SEARCH"];
const METRICS = [...IMPRESSIONS, "CALL_CLICKS", "BUSINESS_DIRECTION_REQUESTS", "WEBSITE_CLICKS", "MESSAGING_CLICKS", "BUSINESS_BOOKINGS"];
const ymd = (iso: string) => { const [y, m, d] = iso.split("-"); return { y: String(Number(y)), m: String(Number(m)), d: String(Number(d)) }; };

/** Soma os números diários do mês do local. O Google omite os dias com valor zero, então a soma de nada é 0. */
export function sumSeries(body: Series): Record<string, number> {
  const sums: Record<string, number> = {};
  for (const m of body.multiDailyMetricTimeSeries ?? []) for (const s of m.dailyMetricTimeSeries ?? []) {
    if (!s.dailyMetric) continue;
    sums[s.dailyMetric] = (sums[s.dailyMetric] ?? 0) + (s.timeSeries?.datedValues ?? []).reduce((a, v) => a + (Number(v.value) || 0), 0);
  }
  return sums;
}

/** Mapeia as métricas do Google para os campos do fechamento mensal. */
export function mapGmn(sums: Record<string, number>): MetaNumbers["values"] {
  const n = (k: string) => sums[k] ?? 0;
  const calls = n("CALL_CLICKS"), directions = n("BUSINESS_DIRECTION_REQUESTS"), website = n("WEBSITE_CLICKS"), chat = n("MESSAGING_CLICKS"), bookings = n("BUSINESS_BOOKINGS");
  return { views: IMPRESSIONS.reduce((a, k) => a + n(k), 0), interactions: calls + directions + website + chat + bookings, calls, directions, website_clicks: website, chat_clicks: chat, bookings };
}

/** Google Meu Negócio (só mensal): visualizações do perfil (Pesquisa + Maps, celular + computador), interações e cada tipo de interação. */
export async function collectGmn(token: string, locationId: string, win: Window): Promise<MetaNumbers> {
  const s = ymd(win.start), e = ymd(win.end);
  const params = new URLSearchParams();
  for (const m of METRICS) params.append("dailyMetrics", m);
  params.set("dailyRange.start_date.year", s.y); params.set("dailyRange.start_date.month", s.m); params.set("dailyRange.start_date.day", s.d);
  params.set("dailyRange.end_date.year", e.y); params.set("dailyRange.end_date.month", e.m); params.set("dailyRange.end_date.day", e.d);
  try {
    const res = await fetch(`https://businessprofileperformance.googleapis.com/v1/locations/${locationId}:fetchMultiDailyMetricsTimeSeries?${params}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    const body = (await res.json().catch(() => ({}))) as Series & { error?: { message?: string; code?: number } };
    if (!res.ok) return { values: {}, notes: [`desempenho: ${body.error?.message ?? `HTTP ${res.status}`}${body.error?.code ? ` (código ${body.error.code})` : ""}`] };
    return { values: mapGmn(sumSeries(body)), notes: ["visualizações = impressões no Maps e na Pesquisa (computador + celular); confira com o painel do Perfil da Empresa"] };
  } catch (err) { return { values: {}, notes: [`desempenho: ${err instanceof Error ? err.message : "falha de rede"}`] }; }
}
