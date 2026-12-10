import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { appUrl } from "./report-data";
import { googleGet, tokenCall, youtubeConfigured } from "./youtube";
import { addDays } from "./dates";
import { parseReport, type Row } from "./ga-data";
import type { GaData, GaTotals } from "./ga-data";

export const gaConfigured = youtubeConfigured; // mesmo cliente OAuth do Google (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)
export const gaRedirectUri = () => process.env.GA_REDIRECT_URI || `${appUrl()}/api/ga/callback`;
export const GA_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";

export const gaAuthorizeUrl = (state: string) =>
  `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: gaRedirectUri(), response_type: "code", scope: GA_SCOPE, access_type: "offline", prompt: "consent select_account", state })}`;
export const gaExchangeCode = (code: string) => tokenCall({ grant_type: "authorization_code", code, redirect_uri: gaRedirectUri() });

type Conn = { organization_id: string; access_token: string; refresh_token: string; expires_at: string | null };
/** Token válido (dura 1 hora): renova quando faltam menos de 5 minutos e grava. */
export async function gaToken(admin: SupabaseClient, c: Conn): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  if (c.expires_at && Date.parse(c.expires_at) - Date.now() > 300_000) return { ok: true, token: c.access_token };
  const r = await tokenCall({ grant_type: "refresh_token", refresh_token: c.refresh_token });
  if (!r.ok) return { ok: false, error: `o Google recusou renovar o acesso (${r.error}); conecte o Google Analytics de novo` };
  await admin.from("ga_connections").update({ access_token: r.t.access_token, expires_at: r.t.expires_in ? new Date(Date.now() + r.t.expires_in * 1000).toISOString() : null, updated_at: new Date().toISOString() }).eq("organization_id", c.organization_id);
  return { ok: true, token: r.t.access_token! };
}

export type GaProperty = { id: string; name: string; account: string };
/** Propriedades GA4 que o login enxerga (resumo de contas). */
export async function listGaProperties(token: string): Promise<{ ok: true; properties: GaProperty[] } | { ok: false; error: string }> {
  const out: GaProperty[] = [];
  let pageToken = "";
  do {
    const r = await googleGet<{ accountSummaries?: { displayName?: string; propertySummaries?: { property: string; displayName?: string }[] }[]; nextPageToken?: string }>("https://analyticsadmin.googleapis.com/v1beta/accountSummaries", token, { pageSize: "200", ...(pageToken ? { pageToken } : {}) });
    if (!r.ok) return { ok: false, error: r.error };
    for (const a of r.data.accountSummaries ?? []) for (const p of a.propertySummaries ?? []) out.push({ id: p.property.replace(/^properties\//, ""), name: p.displayName ?? p.property, account: a.displayName ?? "" });
    pageToken = r.data.nextPageToken ?? "";
  } while (pageToken && out.length < 1000);
  return { ok: true, properties: out };
}

type Req = { dimensions?: string[]; metrics: string[]; limit?: number; order?: string; range?: "cur" | "prev" };
const REPORTS: Record<string, Req> = {
  totals: { metrics: ["activeUsers", "newUsers", "sessions", "engagedSessions", "engagementRate", "screenPageViews", "averageSessionDuration", "bounceRate", "eventCount"] },
  daily: { dimensions: ["date"], metrics: ["sessions", "activeUsers", "screenPageViews"], limit: 40, order: "date" },
  hourly: { dimensions: ["hour"], metrics: ["sessions", "activeUsers"], limit: 30, order: "hour" },
  devices: { dimensions: ["deviceCategory"], metrics: ["sessions", "activeUsers", "engagementRate"], limit: 10 },
  channels: { dimensions: ["sessionDefaultChannelGroup"], metrics: ["sessions", "activeUsers", "engagementRate"], limit: 15 },
  sources: { dimensions: ["sessionSourceMedium"], metrics: ["sessions", "activeUsers", "engagementRate"], limit: 15 },
  pages: { dimensions: ["pagePath"], metrics: ["screenPageViews", "activeUsers", "userEngagementDuration"], limit: 15 },
  landing: { dimensions: ["landingPage"], metrics: ["sessions", "activeUsers", "engagementRate"], limit: 10 },
  countries: { dimensions: ["country"], metrics: ["sessions", "activeUsers"], limit: 10 },
  cities: { dimensions: ["city"], metrics: ["sessions", "activeUsers"], limit: 10 },
  os: { dimensions: ["operatingSystem"], metrics: ["sessions", "activeUsers"], limit: 8 },
  browsers: { dimensions: ["browser"], metrics: ["sessions", "activeUsers"], limit: 8 },
  userType: { dimensions: ["newVsReturning"], metrics: ["sessions", "activeUsers", "engagementRate"], limit: 5 },
  events: { dimensions: ["eventName"], metrics: ["eventCount", "activeUsers"], limit: 15 },
  prev: { metrics: ["activeUsers", "newUsers", "sessions", "engagedSessions", "engagementRate", "screenPageViews", "averageSessionDuration", "bounceRate", "eventCount"], range: "prev" },
};

type Batch = { reports?: { dimensionHeaders?: { name: string }[]; metricHeaders?: { name: string }[]; rows?: { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }[] }[] };

/** Coleta o retrato da semana (start..end) da propriedade e o compara com a semana anterior. Cada relatório falha sozinho. */
export async function collectGa(token: string, propertyId: string, start: string, end: string): Promise<{ data: GaData; notes: string[] }> {
  const notes: string[] = [];
  const days = Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86_400_000) + 1;
  const prev = { start: addDays(start, -days), end: addDays(start, -1) };
  const names = Object.keys(REPORTS);
  const reports: Record<string, Row[]> = {};
  for (let i = 0; i < names.length; i += 5) {
    const slice = names.slice(i, i + 5);
    const requests = slice.map((n) => {
      const q = REPORTS[n];
      const r = q.range === "prev" ? prev : { start, end };
      return {
        dateRanges: [{ startDate: r.start, endDate: r.end }],
        ...(q.dimensions ? { dimensions: q.dimensions.map((name) => ({ name })) } : {}),
        metrics: q.metrics.map((name) => ({ name })),
        ...(q.limit ? { limit: String(q.limit) } : {}),
        ...(q.dimensions ? { orderBys: [q.order ? { dimension: { dimensionName: q.order } } : { metric: { metricName: q.metrics[0] }, desc: true }] } : {}),
      };
    });
    try {
      const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:batchRunReports`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ requests }), cache: "no-store" });
      const body = (await res.json().catch(() => ({}))) as Batch & { error?: { message?: string; code?: number } };
      if (!res.ok) { notes.push(`${slice.join(", ")}: ${body.error?.message ?? `HTTP ${res.status}`}${body.error?.code ? ` (código ${body.error.code})` : ""}`); continue; }
      slice.forEach((n, k) => { reports[n] = parseReport(body.reports?.[k]); });
    } catch (e) { notes.push(`${slice.join(", ")}: ${e instanceof Error ? e.message : "falha de rede"}`); }
  }
  // Conversões (eventos-chave): consulta à parte; propriedades sem eventos-chave configurados podem não responder.
  let keyEvents: number | null = null;
  try {
    const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ dateRanges: [{ startDate: start, endDate: end }], metrics: [{ name: "keyEvents" }] }), cache: "no-store" });
    const b = (await res.json().catch(() => ({}))) as Batch["reports"] extends (infer R)[] | undefined ? R : never;
    if (res.ok) keyEvents = Number(parseReport(b)[0]?.m[0] ?? 0);
  } catch { /* opcional */ }
  const totalsOf = (rows?: Row[]): GaTotals | null => {
    const m = rows?.[0]?.m;
    if (!m) return null;
    return { activeUsers: m[0], newUsers: m[1], sessions: m[2], engagedSessions: m[3], engagementRate: m[4], screenPageViews: m[5], averageSessionDuration: m[6], bounceRate: m[7], eventCount: m[8] };
  };
  const rows = (n: string) => reports[n] ?? [];
  const data: GaData = {
    period: { start, end }, prevPeriod: prev,
    totals: totalsOf(reports.totals), prev: totalsOf(reports.prev), keyEvents,
    daily: rows("daily").map((r) => ({ date: r.d[0], sessions: r.m[0], users: r.m[1], views: r.m[2] })),
    hourly: rows("hourly").map((r) => ({ hour: Number(r.d[0]), sessions: r.m[0], users: r.m[1] })),
    devices: rows("devices").map((r) => ({ name: r.d[0], sessions: r.m[0], users: r.m[1], engagementRate: r.m[2] })),
    channels: rows("channels").map((r) => ({ name: r.d[0], sessions: r.m[0], users: r.m[1], engagementRate: r.m[2] })),
    sources: rows("sources").map((r) => ({ name: r.d[0], sessions: r.m[0], users: r.m[1], engagementRate: r.m[2] })),
    pages: rows("pages").map((r) => ({ name: r.d[0], views: r.m[0], users: r.m[1], avgSeconds: r.m[1] > 0 ? r.m[2] / r.m[1] : 0 })),
    landing: rows("landing").map((r) => ({ name: r.d[0], sessions: r.m[0], users: r.m[1], engagementRate: r.m[2] })),
    countries: rows("countries").map((r) => ({ name: r.d[0], sessions: r.m[0], users: r.m[1] })),
    cities: rows("cities").map((r) => ({ name: r.d[0], sessions: r.m[0], users: r.m[1] })),
    os: rows("os").map((r) => ({ name: r.d[0], sessions: r.m[0], users: r.m[1] })),
    browsers: rows("browsers").map((r) => ({ name: r.d[0], sessions: r.m[0], users: r.m[1] })),
    userType: rows("userType").map((r) => ({ name: r.d[0], sessions: r.m[0], users: r.m[1], engagementRate: r.m[2] })),
    events: rows("events").map((r) => ({ name: r.d[0], count: r.m[0], users: r.m[1] })),
  };
  return { data, notes };
}
