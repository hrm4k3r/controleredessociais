"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/access";
import { loadPlanContext } from "@/lib/ai-context";
import { addMonths, isMonthISO } from "@/lib/monthly";
import { gerarPlano, parseResposta, type Sugestoes } from "@/lib/ai-suggest";
import { isValidISO, weekStart } from "@/lib/dates";

export type GerarState = { ok: true; sugestoes: Sugestoes; clientId: string; next: string } | { ok: false; error: string } | null;

/** Lê os números do mês do cliente e pede à IA (API) o plano do mês seguinte. Não grava nada. */
export async function gerar(_prev: GerarState, fd: FormData): Promise<GerarState> {
  try {
    const sb = await createClient();
    await requireModule(sb, "social");
    const clientId = String(fd.get("client_id") ?? "");
    const month = String(fd.get("month") ?? "");
    if (!clientId || !isMonthISO(month)) return { ok: false, error: "Cliente ou mês inválido." };
    const c = await loadPlanContext(sb, clientId, month);
    const { sugestoes, next } = await gerarPlano(c.report, c.deliveries, c.weeklyGoal, c.networks);
    return { ok: true, sugestoes, clientId, next };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Não foi possível gerar as sugestões." };
  }
}

/** Lê a resposta que a pessoa colou (do Claude no navegador) e devolve as sugestões validadas. Não grava nada. */
export async function lerResposta(_prev: GerarState, fd: FormData): Promise<GerarState> {
  try {
    const sb = await createClient();
    await requireModule(sb, "social");
    const clientId = String(fd.get("client_id") ?? "");
    const month = String(fd.get("month") ?? "");
    const texto = String(fd.get("resposta") ?? "");
    if (!clientId || !isMonthISO(month)) return { ok: false, error: "Cliente ou mês inválido." };
    if (texto.trim().length < 20) return { ok: false, error: "Cole aqui a resposta da IA." };
    if (texto.length > 60_000) return { ok: false, error: "Texto grande demais." };
    const c = await loadPlanContext(sb, clientId, month);
    const next = addMonths(month, 1);
    const sugestoes = parseResposta(texto, { next, networks: c.networks, weeklyGoal: c.weeklyGoal });
    return { ok: true, sugestoes, clientId, next };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Não foi possível ler a resposta." };
  }
}

export type CriarInput = {
  clientId: string;
  tarefas: { titulo: string; notas: string; prazo: string | null }[];
  posts: { data: string; formato: string; tema: string; redes: string[]; resumo: string; notas: string }[];
};
export type CriarResult = { ok: true; tarefas: number; posts: number } | { ok: false; error: string };

/** Cria as tarefas (A fazer) e os posts (Planejado) que a pessoa marcou. */
export async function criar(input: CriarInput): Promise<CriarResult> {
  try {
    const sb = await createClient();
    await requireModule(sb, "social");
    const { data: cl } = await sb.from("clients").select("id").eq("id", input.clientId).maybeSingle();
    if (!cl) return { ok: false, error: "Cliente não encontrado." };
    const { data: acc } = await sb.from("accounts").select("network").eq("client_id", input.clientId);
    const valid = new Set((acc ?? []).map((a) => a.network as string));
    let nT = 0, nP = 0;
    const base = Date.now();
    const tasks = input.tarefas.filter((t) => t.titulo.trim()).slice(0, 20).map((t, i) => {
      const due = t.prazo && isValidISO(t.prazo) ? t.prazo : null;
      return { client_id: input.clientId, title: t.titulo.trim().slice(0, 140), notes: t.notas.trim() || null, status: "a_fazer", due_date: due, week_start: weekStart(due ?? new Date().toISOString().slice(0, 10)), position: base + i };
    });
    if (tasks.length) {
      const { error } = await sb.from("tasks").insert(tasks);
      if (error) return { ok: false, error: error.message };
      nT = tasks.length;
    }
    for (const p of input.posts.slice(0, 40)) {
      if (!isValidISO(p.data) || !p.resumo.trim()) continue;
      const { data: post, error } = await sb.from("posts").insert({ post_date: p.data, planned_date: p.data, client_id: input.clientId, status: "Planejado", format: p.formato || null, theme: p.tema || null, summary: p.resumo.trim(), notes: p.notas.trim() || null }).select("id").single();
      if (error || !post) return { ok: false, error: error?.message ?? "Erro ao criar post." };
      const nets = p.redes.filter((n) => valid.has(n));
      if (nets.length) await sb.from("post_networks").insert(nets.map((network) => ({ post_id: post.id, network })));
      nP++;
    }
    revalidatePath("/", "layout");
    return { ok: true, tarefas: nT, posts: nP };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Não foi possível criar." };
  }
}
