"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/access";
import { isValidISO, todayISO } from "@/lib/dates";
import { dedupeKey, isStatus, listNameFromFile, parseProspects } from "@/lib/prospeccao";

const MAX_BYTES = 2 * 1024 * 1024;
const CHUNK = 200;
const refresh = () => revalidatePath("/prospeccao", "layout");

/** Importa um CSV de prospecção: contatos novos entram; os já existentes (mesmo nome + telefone) só atualizam os dados, mantendo status e anotações. */
export async function importarCsv(fd: FormData) {
  const sb = await createClient();
  const access = await requireModule(sb, "prospeccao");
  if (!access.orgId) redirect("/prospeccao?erro=org");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) redirect("/prospeccao?erro=arquivo");
  if (file.size > MAX_BYTES) redirect("/prospeccao?erro=tamanho");
  const parsed = parseProspects(await file.text());
  if (parsed.error || parsed.rows.length === 0) redirect(`/prospeccao?erro=${encodeURIComponent(parsed.error ? "colunas" : "vazio")}${parsed.error ? `&detalhe=${encodeURIComponent(parsed.error)}` : ""}`);
  const list = String(fd.get("list_name") ?? "").trim().slice(0, 80) || listNameFromFile(file.name);

  const rows = parsed.rows.map((r) => ({ ...r, organization_id: access.orgId, list_name: list, dedupe_key: dedupeKey(r.name, r.phone) }));
  // Mesma empresa repetida no arquivo: fica a última.
  const unique = [...new Map(rows.map((r) => [r.dedupe_key, r])).values()];
  const { data: existing } = await sb.from("prospects").select("dedupe_key").limit(50000);
  const had = new Set((existing ?? []).map((e) => e.dedupe_key as string));
  const atualizados = unique.filter((r) => had.has(r.dedupe_key)).length;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const { error } = await sb.from("prospects").upsert(unique.slice(i, i + CHUNK), { onConflict: "organization_id,dedupe_key" });
    if (error) redirect(`/prospeccao?erro=banco&detalhe=${encodeURIComponent(error.message.slice(0, 140))}`);
  }
  refresh();
  redirect(`/prospeccao?lista=${encodeURIComponent(list)}&novos=${unique.length - atualizados}&atualizados=${atualizados}&ignorados=${parsed.skipped + (rows.length - unique.length)}`);
}

/** Atualiza o acompanhamento de um contato (status, anotação, próximo contato). */
export async function salvarContato(fd: FormData) {
  const sb = await createClient();
  await requireModule(sb, "prospeccao");
  const id = String(fd.get("id") ?? "");
  const status = String(fd.get("status") ?? "");
  const back = String(fd.get("back") ?? "/prospeccao");
  const safeBack = back.startsWith("/prospeccao") ? back : "/prospeccao";
  if (!id || !isStatus(status)) redirect(safeBack);
  const notes = String(fd.get("notes") ?? "").trim().slice(0, 1000) || null;
  const nextRaw = String(fd.get("next_contact") ?? "");
  const patch: Record<string, unknown> = { status, notes, next_contact: isValidISO(nextRaw) ? nextRaw : null };
  const { data: cur } = await sb.from("prospects").select("contacted_at").eq("id", id).maybeSingle();
  if (status !== "novo" && !cur?.contacted_at) patch.contacted_at = todayISO();
  const { error } = await sb.from("prospects").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
  refresh();
  redirect(safeBack);
}
