import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, todayISO } from "@/lib/dates";
import { alertText, pushConfigured, sendPush } from "@/lib/push";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Cron diário (vercel.json: 11:00 UTC = 08:00 em São Paulo). Envia uma notificação push por organização
 * com as tarefas não concluídas atrasadas ou que vencem hoje/amanhã. Exige Authorization: Bearer CRON_SECRET
 * e as chaves VAPID; sem elas não faz nada.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Não autorizado", { status: 401 });
  if (!pushConfigured()) return NextResponse.json({ skipped: "chaves VAPID não configuradas" });
  const sb = createAdminClient();
  const today = todayISO();
  const { data: tasks, error } = await sb.from("tasks").select("organization_id,title,due_date").neq("status", "concluido").not("due_date", "is", null).lte("due_date", addDays(today, 1)).limit(5000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const byOrg = new Map<string, { title: string; due_date: string }[]>();
  for (const t of tasks ?? []) { const k = t.organization_id as string; (byOrg.get(k) ?? byOrg.set(k, []).get(k)!).push({ title: t.title as string, due_date: t.due_date as string }); }
  const out: Record<string, unknown>[] = [];
  for (const [org, list] of byOrg) {
    const msg = alertText(list.sort((a, b) => a.due_date.localeCompare(b.due_date)), today, addDays);
    if (!msg) continue;
    const { data: subs } = await sb.from("push_subscriptions").select("endpoint,p256dh,auth").eq("organization_id", org);
    out.push({ org, tarefas: list.length, entregues: await sendPush(sb, subs ?? [], { ...msg, url: "/tarefas", tag: "prazo-tarefas" }) });
  }
  return NextResponse.json({ today, resultado: out });
}
