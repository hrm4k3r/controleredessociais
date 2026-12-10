import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/access";
import { gaAuthorizeUrl, gaConfigured } from "@/lib/ga";

export const dynamic = "force-dynamic";

/** Começa a conexão OAuth (Google) do Google Analytics: uma por organização, com o login que administra os perfis dos clientes. */
export async function GET() {
  const sb = await createClient();
  await requireModule(sb, "social");
  if (!gaConfigured()) return new NextResponse("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não configurados", { status: 500 });
  const state = crypto.randomUUID();
  const res = NextResponse.redirect(gaAuthorizeUrl(state));
  res.cookies.set("ga_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/ga" });
  return res;
}
