import "server-only";
import * as webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";

export type PushPayload = { title: string; body: string; url?: string; tag?: string };
export const pushConfigured = () => !!(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

/** Envia para todas as assinaturas indicadas; remove as que o navegador já invalidou (404/410). Devolve quantas foram entregues. */
export async function sendPush(sb: SupabaseClient, subs: { endpoint: string; p256dh: string; auth: string }[], payload: PushPayload): Promise<number> {
  if (!pushConfigured()) throw new Error("Chaves VAPID não configuradas");
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:contato@rixxer.com.br", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  let ok = 0;
  const dead: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload)); ok++; }
    catch (e) { const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) dead.push(s.endpoint); }
  }));
  if (dead.length) await sb.from("push_subscriptions").delete().in("endpoint", dead);
  return ok;
}

/** Texto do alerta de prazo: "2 atrasadas, 1 vence hoje". */
export function alertText(tasks: { title: string; due_date: string }[], today: string, addDays: (iso: string, n: number) => string): { title: string; body: string } | null {
  const late = tasks.filter((t) => t.due_date < today);
  const now = tasks.filter((t) => t.due_date === today);
  const next = tasks.filter((t) => t.due_date === addDays(today, 1));
  const parts = [late.length && `${late.length} atrasada${late.length > 1 ? "s" : ""}`, now.length && `${now.length} vence${now.length > 1 ? "m" : ""} hoje`, next.length && `${next.length} vence${next.length > 1 ? "m" : ""} amanhã`].filter(Boolean);
  if (!parts.length) return null;
  const top = [...late, ...now, ...next].slice(0, 3).map((t) => `• ${t.title}`).join("\n");
  return { title: `Tarefas: ${parts.join(", ")}`, body: top };
}
