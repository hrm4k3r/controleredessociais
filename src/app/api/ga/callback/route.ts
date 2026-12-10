import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireModule } from "@/lib/access";
import { gaExchangeCode } from "@/lib/ga";

export const dynamic = "force-dynamic";

/** Volta do Google: confere o state, troca o código pelos tokens e grava a conexão da organização. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => NextResponse.redirect(new URL(`/meta?${q}`, url.origin));
  const sb = await createClient();
  const access = await requireModule(sb, "social");
  const state = url.searchParams.get("state") ?? "";
  const cookie = req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith("ga_state="))?.slice(9);
  if (url.searchParams.get("error")) return back("ga=negado");
  if (!state || !cookie || decodeURIComponent(cookie) !== state) return back("ga=state");
  const code = url.searchParams.get("code");
  if (!code || !access.orgId) return back("ga=codigo");
  const t = await gaExchangeCode(code);
  if (!t.ok) return back(`ga=erro&detalhe=${encodeURIComponent(t.error.slice(0, 120))}`);
  if (!t.t.refresh_token) return back("ga=semrefresh");
  const { error } = await createAdminClient().from("ga_connections").upsert({
    organization_id: access.orgId, access_token: t.t.access_token, refresh_token: t.t.refresh_token,
    expires_at: t.t.expires_in ? new Date(Date.now() + t.t.expires_in * 1000).toISOString() : null, updated_at: new Date().toISOString(),
  }, { onConflict: "organization_id" });
  if (error) return back(`ga=erro&detalhe=${encodeURIComponent(error.message.slice(0, 120))}`);
  const res = back("ok=1");
  res.cookies.delete("ga_state");
  return res;
}
