import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, fmtDiaMes } from "./dates";
import { contractEntries } from "./caixa";
import { expandEvents, COLS as AGENDA_COLS, type AgendaEvent } from "./agenda";
import { effectiveModules, type ModuleId } from "./modules";
import { canSeeFinance, type Role } from "./roles";

/** Um item com data, de qualquer módulo, que merece alerta. */
export type AlertItem = { org: string; module: ModuleId; label: string; title: string; due: string; /** Só este usuário vê (ex.: compromisso privado da agenda). */ userId?: string | null };

/** Janela dos alertas: atrasados (até 60 dias), hoje e os próximos 2 dias. */
export const LOOKBACK_DAYS = 60;
export const AHEAD_DAYS = 2;
export type Bucket = "late" | "today" | "soon";
export function bucketOf(due: string, today: string): Bucket | null {
  if (due < addDays(today, -LOOKBACK_DAYS)) return null;
  if (due < today) return "late";
  if (due === today) return "today";
  if (due <= addDays(today, AHEAD_DAYS)) return "soon";
  return null;
}

const HREF: Record<ModuleId, string> = { social: "/tarefas", dev: "/dev", financeiro: "/caixa", agenda: "/agenda", impressos: "/impressos" };

/** Monta a notificação do usuário: contagens + os itens mais urgentes. null = nada a avisar. */
export function digest(items: AlertItem[], today: string): { title: string; body: string; url: string } | null {
  const rows = items.map((i) => ({ i, b: bucketOf(i.due, today) })).filter((r): r is { i: AlertItem; b: Bucket } => r.b !== null);
  if (!rows.length) return null;
  const n = (b: Bucket) => rows.filter((r) => r.b === b).length;
  const late = n("late"), now = n("today"), soon = n("soon");
  const parts = [late && `${late} atrasado${late > 1 ? "s" : ""}`, now && `${now} vence${now > 1 ? "m" : ""} hoje`, soon && `${soon} vence${soon > 1 ? "m" : ""} em até ${AHEAD_DAYS} dias`].filter(Boolean);
  const rank = { late: 0, today: 1, soon: 2 };
  const sorted = [...rows].sort((a, b) => rank[a.b] - rank[b.b] || a.i.due.localeCompare(b.i.due));
  const body = sorted.slice(0, 5).map((r) => `• ${r.i.label}: ${r.i.title} (${fmtDiaMes(r.i.due)})`).join("\n") + (sorted.length > 5 ? `\n… e mais ${sorted.length - 5}` : "");
  const mods = [...new Set(rows.map((r) => r.i.module))];
  return { title: `Prazos: ${parts.join(", ")}`, body, url: mods.length === 1 ? HREF[mods[0]] : "/modulos" };
}

/** Módulos que o usuário enxerga (mesma regra do menu): contratados ∩ liberados, e o Financeiro só para dono/administrador. */
export function userModules(role: Role | null, member: unknown, org: unknown, env?: string | null): ModuleId[] {
  return effectiveModules({ org, member, role, env }).filter((m) => m !== "financeiro" || canSeeFinance(role));
}

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

/** Lê, de todos os módulos, o que está aberto e com data na janela dos alertas. Cada fonte falha sozinha (tabela ausente não derruba as outras). */
export async function loadAlertItems(sb: SupabaseClient, today: string): Promise<AlertItem[]> {
  const from = addDays(today, -LOOKBACK_DAYS), to = addDays(today, AHEAD_DAYS);
  const out: AlertItem[] = [];
  const run = async (fn: () => Promise<void>) => { try { await fn(); } catch { /* fonte indisponível */ } };
  const rows = async (q: PromiseLike<{ data: unknown[] | null; error: unknown }>) => { const r = await q; return r.error ? [] : ((r.data ?? []) as Record<string, unknown>[]); };

  await Promise.all([
    run(async () => { for (const r of await rows(sb.from("tasks").select("organization_id,title,due_date").neq("status", "concluido").gte("due_date", from).lte("due_date", to).limit(5000)))
      out.push({ org: r.organization_id as string, module: "social", label: "Tarefa", title: r.title as string, due: r.due_date as string }); }),
    run(async () => { for (const r of await rows(sb.from("posts").select("organization_id,post_date,summary,format,clients!inner(name,active)").eq("clients.active", true).in("status", ["Planejado", "Agendado"]).gte("post_date", from).lte("post_date", to).limit(5000))) {
      const c = one(r.clients as { name: string } | { name: string }[] | null);
      out.push({ org: r.organization_id as string, module: "social", label: "Post", title: `${c?.name ? `${c.name} — ` : ""}${(r.summary as string) || (r.format as string) || "sem resumo"}`, due: r.post_date as string }); } }),
    run(async () => { for (const r of await rows(sb.from("dev_items").select("organization_id,title,due_date").neq("status", "concluido").gte("due_date", from).lte("due_date", to).limit(5000)))
      out.push({ org: r.organization_id as string, module: "dev", label: "Item", title: r.title as string, due: r.due_date as string }); }),
    run(async () => { for (const r of await rows(sb.from("dev_milestones").select("organization_id,name,due_date").is("delivered_at", null).gte("due_date", from).lte("due_date", to).limit(5000)))
      out.push({ org: r.organization_id as string, module: "dev", label: "Marco", title: r.name as string, due: r.due_date as string }); }),
    run(async () => { for (const r of await rows(sb.from("dev_projects").select("organization_id,name,due_date").not("status", "in", "(concluido,cancelado)").gte("due_date", from).lte("due_date", to).limit(5000)))
      out.push({ org: r.organization_id as string, module: "dev", label: "Projeto", title: r.name as string, due: r.due_date as string }); }),
    run(async () => { for (const r of await rows(sb.from("fin_entries").select("organization_id,kind,description,due_date").is("paid_date", null).gte("due_date", from).lte("due_date", to).limit(5000)))
      out.push({ org: r.organization_id as string, module: "financeiro", label: r.kind === "saida" ? "Pagar" : "Receber", title: r.description as string, due: r.due_date as string }); }),
    run(async () => {
      const [cl, fin, pay] = await Promise.all([
        rows(sb.from("clients").select("id,name,organization_id").eq("is_internal", false).eq("active", true)),
        rows(sb.from("client_finance").select("client_id,monthly_amount,due_day")),
        rows(sb.from("payments").select("client_id,ref_month,amount_due,paid_date,paid_amount,notes").limit(5000)),
      ]);
      const finBy = new Map(fin.map((f) => [f.client_id as string, f]));
      const orgOf = new Map(cl.map((c) => [c.id as string, c.organization_id as string]));
      const clients = cl.map((c) => ({ id: c.id as string, name: c.name as string, monthly_amount: Number(finBy.get(c.id as string)?.monthly_amount ?? 0), due_day: Number(finBy.get(c.id as string)?.due_day ?? 1) }));
      const payments = pay.map((p) => ({ client_id: p.client_id as string, ref_month: p.ref_month as string, amount_due: p.amount_due == null ? null : Number(p.amount_due), paid_date: (p.paid_date as string | null) ?? null, paid_amount: p.paid_amount == null ? null : Number(p.paid_amount), notes: (p.notes as string | null) ?? null }));
      for (const e of contractEntries(clients, payments, today, null)) {
        if (e.paid_date || e.due_date < from || e.due_date > to || !e.client_id) continue;
        const org = orgOf.get(e.client_id);
        if (org) out.push({ org, module: "financeiro", label: "Receber", title: e.description, due: e.due_date });
      }
    }),
    run(async () => {
      const evs = await rows(sb.from("agenda_events").select(`organization_id,${AGENDA_COLS}`).lte("start_date", to).or(`recur_until.is.null,recur_until.gte.${today}`).limit(5000));
      for (const org of new Set(evs.map((e) => e.organization_id as string))) {
        const mine = evs.filter((e) => e.organization_id === org) as unknown as AgendaEvent[];
        for (const o of expandEvents(mine, today, to)) {
          out.push({ org, module: "agenda", label: "Compromisso", title: `${o.start ? `${o.start} ` : ""}${o.event.title}`, due: o.date, userId: o.event.visibility === "private" ? o.event.user_id : null });
        }
      }
    }),
    run(async () => { for (const r of await rows(sb.from("print_jobs").select("organization_id,title,due_date").not("status", "in", "(entregue,cancelado)").gte("due_date", from).lte("due_date", to).limit(5000)))
      out.push({ org: r.organization_id as string, module: "impressos", label: "Entrega", title: r.title as string, due: r.due_date as string }); }),
    run(async () => { for (const r of await rows(sb.from("print_steps").select("organization_id,title,due_date,print_jobs(title,status)").eq("done", false).gte("due_date", from).lte("due_date", to).limit(5000))) {
      const j = one(r.print_jobs as { title: string; status: string } | { title: string; status: string }[] | null);
      if (j && (j.status === "entregue" || j.status === "cancelado")) continue;
      out.push({ org: r.organization_id as string, module: "impressos", label: "Etapa", title: `${j?.title ? `${j.title} — ` : ""}${r.title}`, due: r.due_date as string }); } }),
    run(async () => { for (const r of await rows(sb.from("print_pages").select("organization_id,title,due_date,print_jobs(title,status)").neq("status", "aprovado").gte("due_date", from).lte("due_date", to).limit(5000))) {
      const j = one(r.print_jobs as { title: string; status: string } | { title: string; status: string }[] | null);
      if (j && (j.status === "entregue" || j.status === "cancelado")) continue;
      out.push({ org: r.organization_id as string, module: "impressos", label: "Página", title: `${j?.title ? `${j.title} — ` : ""}${r.title}`, due: r.due_date as string }); } }),
  ]);
  return out;
}
