"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAccess, requireManager } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { intField, textField } from "@/lib/form";
import { CLIENT_SERVICES, parseModules } from "@/lib/modules";

async function guard() {
  const sb = await createClient();
  const a = await getAccess(sb);
  if (!a) redirect("/login");
  if (a.modules.length === 0) redirect("/modulos");
  return { sb, a };
}
const done = (q: string): never => {
  revalidatePath("/", "layout");
  redirect(`/clientes?${q}`);
};

/** Serviços marcados, limitados aos que a organização contratou. */
const services = (fd: FormData, key: string, allowed: string[]) => parseModules(fd.getAll(key).map(String)).filter((m) => CLIENT_SERVICES.includes(m) && allowed.includes(m));

export async function saveClients(fd: FormData) {
  const { sb, a } = await guard();
  const rows = fd.getAll("id").map(String).map((id) => ({
    id, name: textField(fd.get(`name|${id}`)), weekly_goal: intField(fd.get(`goal|${id}`)) ?? 0,
    modules: services(fd, `svc|${id}`, a.orgModules), active: fd.get(`active|${id}`) === "on",
  }));
  if (rows.some((r) => !r.name)) done("erro=nome");
  if (rows.some((r) => r.active && r.modules.length === 0)) done("erro=servico");
  for (const r of rows) {
    const { error } = await sb.from("clients").update({ name: r.name, weekly_goal: r.weekly_goal, modules: r.modules.length ? r.modules : ["social"], active: r.active }).eq("id", r.id);
    if (error) throw new Error(error.message);
  }
  done("ok=1");
}

export async function addClient(fd: FormData) {
  const { sb, a } = await guard();
  const name = textField(fd.get("name"));
  if (!name) done("erro=nome");
  const mods = services(fd, "svc", a.orgModules);
  if (mods.length === 0) done("erro=servico");
  const { data: dup } = await sb.from("clients").select("id").eq("name", name!).maybeSingle();
  if (dup) done("erro=existe");
  const { data: last } = await sb.from("clients").select("sort").order("sort", { ascending: false }).limit(1);
  const { error } = await sb.from("clients").insert({
    name, modules: mods, weekly_goal: intField(fd.get("goal")) ?? 0, is_internal: fd.get("internal") === "on", sort: (last?.[0]?.sort ?? 0) + 1,
  });
  if (error) throw new Error(error.message);
  done("ok=1");
}

/**
 * Encerra o contrato: desativa o cliente, apaga as chaves de acesso (Pinterest e YouTube), solta o vínculo com a Meta
 * e conclui as tarefas em aberto. O histórico (posts, números, financeiro) é mantido. Só dono/admin.
 */
export async function encerrarContrato(fd: FormData) {
  const sb = await createClient();
  const { orgId } = await requireManager(sb);
  const id = String(fd.get("client_id") ?? "");
  if (!id) done("erro=cliente");
  const { data: cl } = await sb.from("clients").select("id,is_internal").eq("id", id).maybeSingle();
  if (!cl) done("erro=cliente");
  if (cl!.is_internal) done("erro=interno");
  const { data: acc } = await sb.from("accounts").select("id").eq("client_id", id);
  const ids = (acc ?? []).map((a) => a.id as string);
  if (ids.length) {
    const admin = createAdminClient();
    for (const t of ["pinterest_connections", "youtube_connections"]) {
      const { error } = await admin.from(t).delete().eq("organization_id", orgId).in("account_id", ids);
      if (error && !/does not exist|schema cache/i.test(error.message)) throw new Error(error.message);
    }
    const { error: me } = await sb.from("accounts").update({ meta_id: null }).in("id", ids);
    if (me && !/meta_id|schema cache/i.test(me.message)) throw new Error(me.message);
  }
  const { error: te } = await sb.from("tasks").update({ status: "concluido" }).eq("client_id", id).neq("status", "concluido");
  if (te) throw new Error(te.message);
  const { error } = await sb.from("clients").update({ active: false }).eq("id", id);
  if (error) throw new Error(error.message);
  done("ok=1");
}
