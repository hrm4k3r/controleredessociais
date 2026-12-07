"use server";
import { createClient } from "@/lib/supabase/server";

type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Guarda a assinatura push deste aparelho para o usuário logado. */
export async function saveSubscription(sub: Sub): Promise<{ ok: boolean; error?: string }> {
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return { ok: false, error: "Assinatura inválida." };
  const sb = await createClient();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return { ok: false, error: "Faça login novamente." };
  const { error } = await sb.from("push_subscriptions").upsert({ endpoint: sub.endpoint, user_id: u.user.id, p256dh: sub.keys.p256dh, auth: sub.keys.auth }, { onConflict: "endpoint" });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function removeSubscription(endpoint: string): Promise<{ ok: boolean }> {
  const sb = await createClient();
  await sb.from("push_subscriptions").delete().eq("endpoint", endpoint);
  return { ok: true };
}
