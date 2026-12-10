import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lastClosedWeekStart, todayISO } from "@/lib/dates";
import { collectAllGa } from "@/lib/ga-collect";
import { digest, loadAlertItems, userModules } from "@/lib/alerts";
import { pushConfigured, sendPush } from "@/lib/push";
import type { Role } from "@/lib/roles";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Cron diário (vercel.json: 11:00 UTC = 08:00 em São Paulo). Para cada pessoa com alerta ligado, envia UMA notificação push
 * com o que está atrasado, vence hoje ou nos próximos 2 dias nos módulos que ela acessa (tarefas, posts, projetos, marcos,
 * contas a pagar/receber, agenda e impressos). Exige Authorization: Bearer CRON_SECRET e as chaves VAPID.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Não autorizado", { status: 401 });
  const sb = createAdminClient();
  const today = todayISO();
  // Segunda-feira, 08:00 em São Paulo: aproveita esta execução (o plano só permite 2 crons) para guardar o retrato da semana do Google Analytics.
  const analytics = async () => (new Date(`${today}T12:00:00Z`).getUTCDay() === 1 ? await collectAllGa(sb, lastClosedWeekStart()).catch((e) => ({ erro: e instanceof Error ? e.message : "falha" })) : undefined);
  if (!pushConfigured()) return NextResponse.json({ skipped: "chaves VAPID não configuradas", analytics: await analytics() });

  const { data: subs, error } = await sb.from("push_subscriptions").select("endpoint,p256dh,auth,user_id,organization_id").limit(5000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!subs?.length) return NextResponse.json({ today, resultado: [], aviso: "ninguém com alerta ligado", analytics: await analytics() });

  const items = await loadAlertItems(sb, today);
  const orgIds = [...new Set(subs.map((s) => s.organization_id as string))];
  const userIds = [...new Set(subs.map((s) => s.user_id as string))];
  const [{ data: orgs }, { data: members }] = await Promise.all([
    sb.from("organizations").select("id,modules").in("id", orgIds),
    sb.from("organization_members").select("organization_id,user_id,role,modules").in("user_id", userIds).in("organization_id", orgIds),
  ]);
  const orgMods = new Map((orgs ?? []).map((o) => [o.id as string, o.modules]));
  const memberOf = new Map((members ?? []).map((m) => [`${m.organization_id}|${m.user_id}`, m]));

  const out: Record<string, unknown>[] = [];
  for (const userId of userIds) {
    const mine = subs.filter((s) => s.user_id === userId);
    const org = mine[0].organization_id as string;
    const m = memberOf.get(`${org}|${userId}`);
    const mods = userModules((m?.role as Role | undefined) ?? null, m?.modules ?? null, orgMods.get(org) ?? null, process.env.ENABLED_MODULES);
    const list = items.filter((i) => i.org === org && mods.includes(i.module) && (!i.userId || i.userId === userId));
    const msg = digest(list, today);
    if (!msg) continue;
    const ok = await sendPush(sb, mine.map((s) => ({ endpoint: s.endpoint as string, p256dh: s.p256dh as string, auth: s.auth as string })), { ...msg, tag: "prazos" });
    out.push({ usuario: userId.slice(0, 8), itens: list.length, entregues: ok });
  }
  return NextResponse.json({ today, resultado: out, analytics: await analytics() });
}
