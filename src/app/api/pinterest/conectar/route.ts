import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/access";
import { authorizeUrl, pinterestConfigured } from "@/lib/pinterest";

export const dynamic = "force-dynamic";

/** Começa a conexão OAuth de uma conta de Pinterest (a pessoa precisa estar logada no Pinterest do cliente). */
export async function GET(req: Request) {
  const sb = await createClient();
  await requireModule(sb, "social");
  if (!pinterestConfigured()) return new NextResponse("PINTEREST_APP_ID / PINTEREST_APP_SECRET não configurados", { status: 500 });
  const account = new URL(req.url).searchParams.get("conta") ?? "";
  const { data: acc } = await sb.from("accounts").select("id,network").eq("id", account).maybeSingle();
  if (!acc || acc.network !== "Pinterest") return new NextResponse("Conta inválida", { status: 400 });
  const state = `${crypto.randomUUID()}.${account}`;
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set("pin_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/pinterest" });
  return res;
}
