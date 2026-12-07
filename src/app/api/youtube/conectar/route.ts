import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/access";
import { authorizeUrl, youtubeConfigured } from "@/lib/youtube";

export const dynamic = "force-dynamic";

/** Começa a conexão OAuth (Google) de uma conta de YouTube; a pessoa escolhe o canal na tela do Google. */
export async function GET(req: Request) {
  const sb = await createClient();
  await requireModule(sb, "social");
  if (!youtubeConfigured()) return new NextResponse("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não configurados", { status: 500 });
  const account = new URL(req.url).searchParams.get("conta") ?? "";
  const { data: acc } = await sb.from("accounts").select("id,network").eq("id", account).maybeSingle();
  if (!acc || acc.network !== "YouTube") return new NextResponse("Conta inválida", { status: 400 });
  const state = `${crypto.randomUUID()}.${account}`;
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set("yt_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/youtube" });
  return res;
}
