import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { appUrl } from "./report-data";
import type { MetaNumbers, Window } from "./meta-collect";

const API = "https://api.pinterest.com/v5";
export const pinterestConfigured = () => !!(process.env.PINTEREST_APP_ID && process.env.PINTEREST_APP_SECRET);
export const redirectUri = () => process.env.PINTEREST_REDIRECT_URI || `${appUrl()}/api/pinterest/callback`;
export const SCOPES = "user_accounts:read";
const basic = () => `Basic ${Buffer.from(`${process.env.PINTEREST_APP_ID}:${process.env.PINTEREST_APP_SECRET}`).toString("base64")}`;

export const authorizeUrl = (state: string) =>
  `https://www.pinterest.com/oauth/?${new URLSearchParams({ client_id: process.env.PINTEREST_APP_ID!, redirect_uri: redirectUri(), response_type: "code", scope: SCOPES, state })}`;

type TokenResp = { access_token?: string; refresh_token?: string; expires_in?: number; refresh_token_expires_in?: number; message?: string };
async function tokenCall(body: Record<string, string>): Promise<{ ok: true; t: TokenResp } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${API}/oauth/token`, { method: "POST", headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body), cache: "no-store" });
    const t = (await res.json().catch(() => ({}))) as TokenResp;
    if (!res.ok || !t.access_token) return { ok: false, error: t.message ?? `HTTP ${res.status}` };
    return { ok: true, t };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "falha de rede" }; }
}
const inSeconds = (n?: number) => (n ? new Date(Date.now() + n * 1000).toISOString() : null);

export const exchangeCode = (code: string) => tokenCall({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });

type Conn = { account_id: string; access_token: string; refresh_token: string | null; expires_at: string | null };

/** Devolve um token válido; renova (e grava) se faltar menos de 1 dia para vencer. */
export async function validToken(admin: SupabaseClient, c: Conn): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const soon = c.expires_at && Date.parse(c.expires_at) - Date.now() < 86400_000;
  if (!soon) return { ok: true, token: c.access_token };
  if (!c.refresh_token) return { ok: false, error: "conexão expirada: conecte o Pinterest de novo" };
  const r = await tokenCall({ grant_type: "refresh_token", refresh_token: c.refresh_token, refresh_on: "true" });
  if (!r.ok) return { ok: false, error: `não foi possível renovar o acesso (${r.error}); conecte o Pinterest de novo` };
  await admin.from("pinterest_connections").update({ access_token: r.t.access_token, refresh_token: r.t.refresh_token ?? c.refresh_token, expires_at: inSeconds(r.t.expires_in), refresh_expires_at: inSeconds(r.t.refresh_token_expires_in), updated_at: new Date().toISOString() }).eq("account_id", c.account_id);
  return { ok: true, token: r.t.access_token! };
}

async function get<T>(path: string, token: string, params: Record<string, string> = {}): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    const body = (await res.json().catch(() => ({}))) as { message?: string; code?: number } & T;
    if (!res.ok) return { ok: false, error: `${body.message ?? `HTTP ${res.status}`}${body.code ? ` (código ${body.code})` : ""}` };
    return { ok: true, data: body as T };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "falha de rede" }; }
}

export const fetchProfile = (token: string) => get<{ username?: string; follower_count?: number }>("user_account", token);

type Analytics = { all?: { summary_metrics?: Record<string, number> } };
/** Pinterest: seguidores atuais + impressões, engajamentos e cliques de saída do período (todos os tipos de conteúdo). */
export async function collectPinterest(token: string, win: Window): Promise<MetaNumbers> {
  const values: MetaNumbers["values"] = {};
  const notes: string[] = [];
  const p = await fetchProfile(token);
  if (p.ok && typeof p.data.follower_count === "number") values.followers = p.data.follower_count; else notes.push(`seguidores: ${p.ok ? "sem dado" : p.error}`);
  const q = (metrics: string) => get<Analytics>("user_account/analytics", token, { start_date: win.start, end_date: win.end, metric_types: metrics, from_claimed_content: "BOTH", pin_format: "ALL", app_types: "ALL", content_type: "ALL", split_field: "NO_SPLIT" });
  const a = await q("IMPRESSION,ENGAGEMENT,OUTBOUND_CLICK");
  if (a.ok) {
    const s = a.data.all?.summary_metrics ?? {};
    if (typeof s.IMPRESSION === "number") values.views = s.IMPRESSION;
    if (typeof s.ENGAGEMENT === "number") values.interactions = s.ENGAGEMENT;
    if (typeof s.OUTBOUND_CLICK === "number") values.clicks = s.OUTBOUND_CLICK;
  } else notes.push(`análises: ${a.error}`);
  // "Público total" tenta à parte: se a API não oferecer, o alcance fica para lançar à mão.
  const r = await q("TOTAL_AUDIENCE");
  const aud = r.ok ? r.data.all?.summary_metrics?.TOTAL_AUDIENCE : undefined;
  if (typeof aud === "number") values.reach = aud; else notes.push("alcance (público total) não disponível pela API: lance à mão");
  return { values, notes };
}
