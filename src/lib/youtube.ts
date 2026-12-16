import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { appUrl } from "./report-data";
import type { MetaNumbers, Window } from "./meta-collect";

export const youtubeConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const redirectUri = () => process.env.YOUTUBE_REDIRECT_URI || `${appUrl()}/api/youtube/callback`;
export const SCOPES = "https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.readonly";

export const authorizeUrl = (state: string) =>
  `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(), response_type: "code", scope: SCOPES, access_type: "offline", prompt: "consent select_account", state })}`;

type TokenResp = { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
export async function tokenCall(body: Record<string, string>): Promise<{ ok: true; t: TokenResp } | { ok: false; error: string }> {
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...body }), cache: "no-store" });
    const t = (await res.json().catch(() => ({}))) as TokenResp;
    if (!res.ok || !t.access_token) return { ok: false, error: t.error_description ?? t.error ?? `HTTP ${res.status}` };
    return { ok: true, t };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "falha de rede" }; }
}
const inSeconds = (n?: number) => (n ? new Date(Date.now() + n * 1000).toISOString() : null);

export const exchangeCode = (code: string) => tokenCall({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });

type Conn = { account_id: string; access_token: string; refresh_token: string; expires_at: string | null };
/** Token válido: o do Google dura 1 hora, então renova quando faltam menos de 5 minutos (e grava). */
export async function validToken(admin: SupabaseClient, c: Conn): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  if (c.expires_at && Date.parse(c.expires_at) - Date.now() > 300_000) return { ok: true, token: c.access_token };
  const r = await tokenCall({ grant_type: "refresh_token", refresh_token: c.refresh_token });
  if (!r.ok) return { ok: false, error: `o Google recusou renovar o acesso (${r.error}); conecte o YouTube de novo` };
  await admin.from("youtube_connections").update({ access_token: r.t.access_token, expires_at: inSeconds(r.t.expires_in), updated_at: new Date().toISOString() }).eq("account_id", c.account_id);
  return { ok: true, token: r.t.access_token! };
}

export async function googleGet<T>(url: string, token: string, params: Record<string, string>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${url}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
    if (!res.ok) return { ok: false, error: `${body.error?.message ?? `HTTP ${res.status}`}${body.error?.code ? ` (código ${body.error.code})` : ""}` };
    return { ok: true, data: body as T };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "falha de rede" }; }
}

type Channels = { items?: { id: string; snippet?: { title?: string }; statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean } }[] };
export const fetchChannel = (token: string) => googleGet<Channels>("https://www.googleapis.com/youtube/v3/channels", token, { part: "snippet,statistics", mine: "true" });

type Report = { columnHeaders?: { name: string }[]; rows?: number[][] };
/** YouTube: inscritos atuais + visualizações e interações (gostei + comentários + compartilhamentos) do período. Alcance (espectadores únicos) e cliques não existem na API. */
export async function collectYoutube(token: string, win: Window): Promise<MetaNumbers> {
  const values: MetaNumbers["values"] = {};
  const notes: string[] = [];
  const ch = await fetchChannel(token);
  const st = ch.ok ? ch.data.items?.[0]?.statistics : undefined;
  if (st && !st.hiddenSubscriberCount && st.subscriberCount != null) values.followers = Number(st.subscriberCount);
  else notes.push(`inscritos: ${ch.ok ? "o canal oculta o número de inscritos" : ch.error}`);
  const q = (metrics: string) => googleGet<Report>("https://youtubeanalytics.googleapis.com/v2/reports", token, { ids: "channel==MINE", startDate: win.start, endDate: win.end, metrics });
  const r = await q("views,likes,comments,shares");
  const row = r.ok ? r.data.rows?.[0] : undefined;
  if (row) { values.views = row[0] ?? 0; values.interactions = (row[1] ?? 0) + (row[2] ?? 0) + (row[3] ?? 0); }
  else notes.push(r.ok ? "análises: o YouTube não devolveu linhas no período (0 visualizações?)" : `análises: ${r.error}`);
  // Alcance (espectadores únicos): a YouTube Analytics API não tem essa métrica ("uniques" retorna erro 400 de identificador desconhecido). Lançar à mão.
  notes.push("YouTube, alcance: a API do YouTube não entrega espectadores únicos. Lance do Studio (Insights → aba Público → Espectadores únicos, período da semana).");
  return { values, notes };
}
