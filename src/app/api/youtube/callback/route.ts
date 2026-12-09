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
  if (!item?.id) return back("yt=semcanal");
  const admin = createAdminClient();
  // Proteção: o mesmo canal não pode ficar ligado a dois clientes (acontece quando o login usado não administra o canal do cliente).
  const { data: dup } = await admin.from("youtube_connections").select("account_id").eq("organization_id", acc.organization_id).eq("channel_id", item.id).neq("account_id", acc.id).limit(1);
  if (dup?.length) {
    const { data: other } = await sb.from("accounts").select("clients(name)").eq("id", dup[0].account_id as string).maybeSingle();
    const c = other?.clients as { name: string } | { name: string }[] | null | undefined;
    const nome = (Array.isArray(c) ? c[0]?.name : c?.name) ?? "outro cliente";
    return back(`yt=duplicado&canal=${encodeURIComponent(item.snippet?.title ?? "")}&outro=${encodeURIComponent(nome)}`);
  }
  const { error } = await admin.from("youtube_connections").upsert({
    organization_id: acc.organization_id, account_id: acc.id, channel_id: item.id, channel_title: item?.snippet?.title ?? null,
    access_token: t.t.access_token, refresh_token: t.t.refresh_token, expires_at: t.t.expires_in ? new Date(Date.now() + t.t.expires_in * 1000).toISOString() : null, updated_at: new Date().toISOString(),
  }, { onConflict: "account_id" });
  if (error) return back(`yt=erro&detalhe=${encodeURIComponent(error.message.slice(0, 120))}`);
  const res = back("ok=1");
  res.cookies.delete("yt_state");
  return res;
}
