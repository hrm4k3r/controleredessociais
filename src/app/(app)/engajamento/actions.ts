"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isValidISO } from "@/lib/dates";
import { cleanHandle, isField } from "@/lib/engagement";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const TABLE = "engagement_log";
const MISSING = "Não foi possível salvar. Se for a primeira vez, rode a migração supabase/migrations/20261221000001_engajamento.sql no Supabase.";

/** Soma ou tira 1 de um contador do dia (nunca abaixo de zero) e devolve o novo valor. */
export async function bumpEngagement(client_id: string, day: string, field: string, delta: number): Promise<R<{ value: number }>> {
  if (!client_id || !isValidISO(day) || !isField(field) || (delta !== 1 && delta !== -1)) return { ok: false, error: "Dados inválidos." };
  const sb = await createClient();
  const { data, error } = await sb.from(TABLE).select(field).eq("client_id", client_id).eq("day", day).maybeSingle();
  if (error) return { ok: false, error: MISSING };
  const cur = Number((data as Record<string, unknown> | null)?.[field] ?? 0);
  const value = Math.max(0, cur + delta);
  const { error: e2 } = await sb.from(TABLE).upsert({ client_id, day, [field]: value, updated_at: new Date().toISOString() }, { onConflict: "client_id,day" });
  if (e2) return { ok: false, error: e2.message };
  revalidatePath("/engajamento");
  return { ok: true, value };
}

export async function addProfile(formData: FormData): Promise<void> {
  const client_id = String(formData.get("client_id") ?? "");
  const handle = cleanHandle(String(formData.get("handle") ?? ""));
  const note = String(formData.get("note") ?? "").trim().slice(0, 120);
  if (!client_id || !handle) return;
  const sb = await createClient();
  await sb.from("engagement_profiles").upsert({ client_id, handle, note: note || null }, { onConflict: "client_id,handle", ignoreDuplicates: true });
  revalidatePath("/engajamento");
}

export async function markProfileCommented(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const day = String(formData.get("day") ?? "");
  if (!id || !isValidISO(day)) return;
  const sb = await createClient();
  await sb.from("engagement_profiles").update({ last_commented_on: day }).eq("id", id);
  revalidatePath("/engajamento");
}

export async function removeProfile(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const sb = await createClient();
  await sb.from("engagement_profiles").delete().eq("id", id);
  revalidatePath("/engajamento");
}

/** Observação do dia (alvos, grupos usados...). */
export async function saveEngagementNote(client_id: string, day: string, notes: string): Promise<R> {
  if (!client_id || !isValidISO(day)) return { ok: false, error: "Dados inválidos." };
  const sb = await createClient();
  const text = notes.trim().slice(0, 1000);
  const { error } = await sb.from(TABLE).upsert({ client_id, day, notes: text || null, updated_at: new Date().toISOString() }, { onConflict: "client_id,day" });
  if (error) return { ok: false, error: error.message.includes("engagement_log") ? MISSING : error.message };
  revalidatePath("/engajamento");
  return { ok: true };
}
