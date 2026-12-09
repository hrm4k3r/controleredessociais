import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireModule } from "@/lib/access";
import { exchangeCode, fetchProfile } from "@/lib/pinterest";

export const dynamic = "force-dynamic";

/** Volta do Pinterest: confere o state, troca o código pelos tokens e grava a conexão da conta. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => NextResponse.redirect(new URL(`/meta?${q}`, url.origin));
  const sb = await createClient();
  await requireModule(sb, "social");
  const state = url.searchParams.get("state") ?? "";
  const cookie = req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith("pin_state="))?.slice(10);
  if (url.searchParams.get("error")) return back("pin=negado");
  if (!state || !cookie || decodeURIComponent(cookie) !== state) return back("pin=state");
  const account = state.split(".")[1];
  const code = url.searchParams.get("code");
  if (!code) return back("pin=codigo");
  const { data: acc } = await sb.from("accounts").select("id,organization_id,network").eq("id", account).maybeSingle();
  if (!acc || acc.network !== "Pinterest") return back("pin=conta");
  const t = await exchangeCode(code);
  if (!t.ok) return back(`pin=erro&detalhe=${encodeURIComponent(t.error.slice(0, 120))}`);
  const p = await fetchProfile(t.t.access_token!);
  const sec = (n?: number) => (n ? new Date(Date.now() + n * 1000).toISOString() : null);
  const admin = createAdminClient();
  const uname = p.ok ? p.data.username ?? null : null;
  if (uname) {
    // Proteção: a mesma conta do Pinterest não pode ficar ligada a dois clientes.
    const { data: dup } = await admin.from("pinterest_connections").select("account_id").eq("organization_id", acc.organization_id).eq("username", uname).neq("account_id", acc.id).limit(1);
    if (dup?.length) {
      const { data: other } = await sb.from("accounts").select("clients(name)").eq("id", dup[0].account_id as string).maybeSingle();
      const c = other?.clients as { name: string } | { name: string }[] | null | undefined;
      const nome = (Array.isArray(c) ? c[0]?.name : c?.name) ?? "outro cliente";
      return back(`pin=duplicado&canal=${encodeURIComponent(uname)}&outro=${encodeURIComponent(nome)}`);
    }
  }
  const { error } = await admin.from("pinterest_connections").upsert({
    organization_id: acc.organization_id, account_id: acc.id, username: p.ok ? p.data.username ?? null : null,
    access_token: t.t.access_token, refresh_token: t.t.refresh_token ?? null, expires_at: sec(t.t.expires_in), refresh_expires_at: sec(t.t.refresh_token_expires_in), updated_at: new Date().toISOString(),
  }, { onConflict: "account_id" });
  if (error) return back(`pin=erro&detalhe=${encodeURIComponent(error.message.slice(0, 120))}`);
  const res = back("ok=1");
  res.cookies.delete("pin_state");
  return res;
}
