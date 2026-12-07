import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireModule } from "@/lib/access";
import { exchangeCode, fetchChannel } from "@/lib/youtube";

export const dynamic = "force-dynamic";

/** Volta do Google: confere o state, troca o código pelos tokens e grava a conexão da conta. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => NextResponse.redirect(new URL(`/meta?${q}`, url.origin));
  const sb = await createClient();
  await requireModule(sb, "social");
  const state = url.searchParams.get("state") ?? "";
  const cookie = req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith("yt_state="))?.slice(9);
  if (url.searchParams.get("error")) return back("yt=negado");
  if (!state || !cookie || decodeURIComponent(cookie) !== state) return back("yt=state");
  const account = state.split(".")[1];
  const code = url.searchParams.get("code");
  if (!code) return back("yt=codigo");
  const { data: acc } = await sb.from("accounts").select("id,organization_id,network").eq("id", account).maybeSingle();
  if (!acc || acc.network !== "YouTube") return back("yt=conta");
  const t = await exchangeCode(code);
  if (!t.ok) return back(`yt=erro&detalhe=${encodeURIComponent(t.error.slice(0, 120))}`);
  if (!t.t.refresh_token) return back("yt=semrefresh");
  const ch = await fetchChannel(t.t.access_token!);
  const item = ch.ok ? ch.data.items?.[0] : undefined;
  const admin = createAdminClient();
  const { error } = await admin.from("youtube_connections").upsert({
    organization_id: acc.organization_id, account_id: acc.id, channel_id: item?.id ?? null, channel_title: item?.snippet?.title ?? null,
    access_token: t.t.access_token, refresh_token: t.t.refresh_token, expires_at: t.t.expires_in ? new Date(Date.now() + t.t.expires_in * 1000).toISOString() : null, updated_at: new Date().toISOString(),
  }, { onConflict: "account_id" });
  if (error) return back(`yt=erro&detalhe=${encodeURIComponent(error.message.slice(0, 120))}`);
  const res = back("ok=1");
  res.cookies.delete("yt_state");
  return res;
}
