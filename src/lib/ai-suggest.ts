import { FORMAT_SEP } from "@/lib/format";
import { DEFAULT_FORMATS, DEFAULT_THEMES } from "./constants";
import { addDays, fmtData, isValidISO, monthEnd, diaSemana } from "./dates";
import { datasDoMes } from "./datas-importantes";
import { addMonths, fmtMes, type Deliveries, type MonthlyReport } from "./monthly";

export type Sugestoes = {
  analise: string[];
  tarefas: { titulo: string; notas: string; prazo: string | null }[];
  posts: { data: string; formato: string; tema: string; redes: string[]; resumo: string; notas: string }[];
};

const nf = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR"));

/** Resume o mês (números, entregas, anotações) em texto para a IA. */
export function describeMonth(report: MonthlyReport, deliveries: Deliveries | null, weeklyGoal: number): string {
  const out: string[] = [];
  out.push(`Cliente: ${report.client.name}. Mês analisado: ${fmtMes(report.month)}${report.firstMonth ? " (primeiro mês com números: não há comparação com o mês anterior)" : ""}.`);
  out.push("Totais (mês atual | mês anterior | variação):");
  for (const l of report.lines) out.push(`- ${l.label}: ${l.pct ? `${((l.after ?? 0) * 100).toFixed(1)}%` : nf(l.after)} | ${l.before == null ? "—" : l.pct ? `${(l.before * 100).toFixed(1)}%` : nf(l.before)} | ${l.delta == null ? "—" : l.pct ? `${(l.delta * 100).toFixed(1)} p.p.` : `${l.delta > 0 ? "+" : ""}${nf(l.delta)}${l.deltaPct != null ? ` (${Math.round(l.deltaPct * 100)}%)` : ""}`}`);
  for (const it of report.items.filter((i) => i.has)) {
    out.push(`Rede ${it.network}:`);
    for (const l of it.lines) if (!(it.network.toLowerCase().includes("google") && l.pct)) out.push(`  - ${l.label}: ${l.pct ? `${((l.after ?? 0) * 100).toFixed(1)}%` : nf(l.after)} (antes: ${l.before == null ? "—" : l.pct ? `${(l.before * 100).toFixed(1)}%` : nf(l.before)})`);
    for (const g of it.google) if (g.cur != null) out.push(`  - ${g.label}: ${nf(g.cur)} (antes: ${nf(g.prev)})`);
    if (it.learning) out.push(`  - Anotação do mês: ${it.learning}`);
  }
  if (deliveries) {
    out.push(`Publicações no mês: ${deliveries.total} (meta proporcional: ${deliveries.goal ?? "—"}; meta semanal: ${weeklyGoal}).`);
    const fmts = new Map<string, number>();
    for (const f of deliveries.byFormat) for (const one of f.label.split(FORMAT_SEP)) fmts.set(one, (fmts.get(one) ?? 0) + f.n);
    if (fmts.size) out.push(`Por formato (um post com vários formatos conta em cada um): ${[...fmts].map(([k, n]) => `${k} ${n}`).join(", ")}.`);
    if (deliveries.byNetwork.length) out.push(`Por rede: ${deliveries.byNetwork.map((f) => `${f.label} ${f.n}`).join(", ")}.`);
    if (deliveries.posts.length) out.push(`Posts publicados: ${deliveries.posts.slice(0, 20).map((p) => `${fmtData(p.date)} ${(p.format ?? "").split(FORMAT_SEP).join(" e ")} ${p.summary ?? ""}`.trim()).join(" | ")}`);
  }
  if (report.note?.comment) out.push(`Comentário do mês: ${report.note.comment}`);
  if (report.note?.next_steps) out.push(`Próximos passos já anotados: ${report.note.next_steps}`);
  return out.join("\n");
}

export function buildPrompt(report: MonthlyReport, deliveries: Deliveries | null, weeklyGoal: number, networks: string[]) {
  const next = addMonths(report.month, 1);
  const datas = datasDoMes(next).map((d) => `${fmtData(d.date)} (${diaSemana(d.date)}) - ${d.nome} [${d.tipo}]`).join("\n") || "nenhuma data nacional relevante";
  const system = `Você é um estrategista de redes sociais de uma agência brasileira. Analisa os números do mês de um cliente e propõe o plano do mês seguinte.
Regras:
- Responda em português do Brasil, direto e prático, sem jargão desnecessário; não invente números que não estejam nos dados.
- Baseie-se nos resultados (o que subiu, o que caiu, que formato/rede performou) e nas datas importantes do mês seguinte.
- As datas importantes são só uma lista geral do Brasil: use apenas as que fazem sentido para o tipo de negócio do cliente e ignore as demais (por exemplo, um ferro-velho ou comércio B2B não precisa de conteúdo de Natal, Dia dos Namorados etc.). Se o negócio do cliente for informado, ele manda; se não for, deduza pelo nome e pelos dados e não force datas comemorativas.
- Respeite a capacidade: a meta é de ${weeklyGoal} posts por semana. Proponha, no máximo, essa quantidade de posts por semana no mês seguinte.
- Use somente estes formatos: ${DEFAULT_FORMATS.join(", ")}. Temas sugeridos: ${DEFAULT_THEMES.join(", ")}.
- Use somente estas redes nos posts: ${networks.join(", ")}.
- Datas no formato AAAA-MM-DD, todas dentro de ${fmtMes(next)}. Tarefas podem ter prazo até o fim do mês seguinte.
- Quando uma tarefa depender do cliente (pedir material, aprovação, informação), preencha "mensagem_cliente" com a mensagem pronta para enviar a ele no WhatsApp: educada, direta, começando com saudação, com o que precisamos e por quê. Nas demais tarefas, deixe "mensagem_cliente" como "".
- REGRA IMPORTANTE: "posts" só pode conter conteúdo que será PUBLICADO nas redes (com formato e tema definidos). Reunião, pedir material ao cliente, conferir números, organizar perfil, alinhar estratégia e qualquer outro trabalho interno vão SEMPRE em "tarefas", nunca em "posts".
- Tarefas são trabalho da equipe (criar roteiro, gravar, pedir material ao cliente, ajustar perfil, coletar números...). Posts são conteúdos a publicar. Não duplique: um post não precisa de tarefa própria.
- Seja honesto quando os dados forem poucos (por exemplo, primeiro mês ou números zerados) e diga isso na análise.`;
  const user = `${describeMonth(report, deliveries, weeklyGoal)}

Mês a planejar: ${fmtMes(next)} (de ${fmtData(next)} a ${fmtData(monthEnd(next))}).
Datas importantes do mês:
${datas}

Gere a análise e o plano chamando a ferramenta "plano_do_mes".`;
  return { system, user, next };
}

export const TOOL = {
  name: "plano_do_mes",
  description: "Análise do mês e plano do mês seguinte: tarefas e posts.",
  input_schema: {
    type: "object",
    properties: {
      analise: { type: "array", items: { type: "string" }, description: "3 a 6 pontos curtos: o que funcionou, o que preocupa, o que fazer." },
      tarefas: { type: "array", items: { type: "object", properties: { titulo: { type: "string" }, notas: { type: "string" }, mensagem_cliente: { type: "string", description: "Só se a tarefa depende do cliente: mensagem pronta para enviar a ele (saudação, pedido claro, motivo). Vazio nas demais." }, prazo: { type: "string", description: "AAAA-MM-DD" } }, required: ["titulo", "notas", "prazo"] } },
      posts: { type: "array", items: { type: "object", properties: { data: { type: "string", description: "AAAA-MM-DD" }, formato: { type: "string" }, tema: { type: "string" }, redes: { type: "array", items: { type: "string" } }, resumo: { type: "string", description: "Ideia do post em uma frase." }, notas: { type: "string", description: "Por que este post (dado ou data que justifica)." } }, required: ["data", "formato", "tema", "redes", "resumo", "notas"] } },
    },
    required: ["analise", "tarefas", "posts"],
  },
} as const;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Começo de frase de quem descreve trabalho interno, não conteúdo a publicar. */
const TAREFA_RE = /^\s*(pedir|solicitar|cobrar|agendar|marcar|reuni[aã]o|alinhar|conferir|checar|verificar|organizar|ajustar|atualizar|revisar|coletar|levantar|enviar|definir|combinar|confirmar|criar (o )?(perfil|conta)|configurar)\b/i;

/** Valida e limpa a resposta da IA (datas dentro do mês, formatos e redes válidos, limites de quantidade). */
export function sanitize(raw: unknown, ctx: { next: string; networks: string[]; weeklyGoal: number }): Sugestoes {
  const r = (raw ?? {}) as Record<string, unknown>;
  const from = ctx.next, to = monthEnd(ctx.next);
  const inMonth = (d: unknown): d is string => typeof d === "string" && isValidISO(d) && d >= from && d <= to;
  const analise = (Array.isArray(r.analise) ? r.analise : []).map((x) => str(x, 1500)).filter(Boolean).slice(0, 8);
  const tarefas = (Array.isArray(r.tarefas) ? r.tarefas : []).map((t) => {
    const o = t as Record<string, unknown>;
    const prazo = typeof o.prazo === "string" && isValidISO(o.prazo) && o.prazo >= addDays(from, -10) && o.prazo <= to ? o.prazo : null;
    const msg = str(o.mensagem_cliente, 1200);
    const notas = [str(o.notas, 1000), msg && `Enviar ao cliente: ${msg}`].filter(Boolean).join("\n\n");
    return { titulo: str(o.titulo, 140), notas, prazo };
  }).filter((t) => t.titulo).slice(0, 12);
  const maxPosts = Math.max(1, Math.ceil(ctx.weeklyGoal * 5));
  const movidas: typeof tarefas = [];
  const posts = (Array.isArray(r.posts) ? r.posts : []).filter((p) => {
    // Post é só conteúdo a publicar. O que parece trabalho da equipe (reunião, pedir material, conferir números) vira tarefa.
    const o = p as Record<string, unknown>;
    const resumo = str(o.resumo, 400);
    const semFormato = !str(o.formato, 40) && !str(o.tema, 60);
    if (!(semFormato || TAREFA_RE.test(resumo))) return true;
    const prazo = inMonth(o.data) ? o.data : null;
    if (resumo) movidas.push({ titulo: resumo.slice(0, 140), notas: str(o.notas, 1000), prazo });
    return false;
  }).map((p) => {
    const o = p as Record<string, unknown>;
    const formato = DEFAULT_FORMATS.find((f) => f.toLowerCase() === str(o.formato, 40).toLowerCase()) ?? "Outro";
    const redes = (Array.isArray(o.redes) ? o.redes : []).map((x) => str(x, 40)).filter((x) => ctx.networks.includes(x));
    return { data: inMonth(o.data) ? o.data : "", formato, tema: str(o.tema, 60), redes, resumo: str(o.resumo, 400), notas: str(o.notas, 800) };
  }).filter((p) => p.data && p.resumo).sort((a, b) => a.data.localeCompare(b.data)).slice(0, maxPosts);
  return { analise, tarefas: [...tarefas, ...movidas].slice(0, 12), posts };
}

/** Chama a API da Anthropic (Messages) forçando a saída estruturada. Lança erro legível se algo falhar. */
export async function gerarPlano(report: MonthlyReport, deliveries: Deliveries | null, weeklyGoal: number, networks: string[]): Promise<{ sugestoes: Sugestoes; next: string }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("Falta configurar a chave da IA (ANTHROPIC_API_KEY) nas variáveis de ambiente.");
  const { system, user, next } = buildPrompt(report, deliveries, weeklyGoal, networks);
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: process.env.AI_MODEL || "claude-sonnet-5-5", max_tokens: 4096, system, messages: [{ role: "user", content: user }], tools: [TOOL], tool_choice: { type: "tool", name: TOOL.name } }),
    signal: AbortSignal.timeout(110_000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(res.status === 401 ? "A chave da IA foi recusada (ANTHROPIC_API_KEY inválida)." : res.status === 429 ? "Limite de uso da IA atingido; tente de novo em instantes." : `Erro da IA (${res.status}). ${detail.slice(0, 200)}`);
  }
  const body = (await res.json()) as { content?: { type: string; input?: unknown }[] };
  const tool = body.content?.find((c) => c.type === "tool_use");
  if (!tool) throw new Error("A IA não devolveu um plano. Tente de novo.");
  return { sugestoes: sanitize(tool.input, { next, networks, weeklyGoal }), next };
}

/** Pedido completo para colar numa conversa com a IA (sem API): instruções + dados + formato JSON da resposta. */
export function buildManualPrompt(report: MonthlyReport, deliveries: Deliveries | null, weeklyGoal: number, networks: string[]): { text: string; next: string } {
  const { system, user, next } = buildPrompt(report, deliveries, weeklyGoal, networks);
  const exemplo = { analise: ["ponto 1", "ponto 2"], tarefas: [{ titulo: "…", notas: "…", mensagem_cliente: "mensagem pronta para o cliente, ou vazio se a tarefa é só da equipe", prazo: `${next.slice(0, 7)}-10` }], posts: [{ data: `${next.slice(0, 7)}-12`, formato: DEFAULT_FORMATS[0], tema: DEFAULT_THEMES[0], redes: [networks[0] ?? "Instagram"], resumo: "ideia do post em uma frase", notas: "por que este post" }] };
  const text = `${system}

${user.replace('Gere a análise e o plano chamando a ferramenta "plano_do_mes".', "Gere a análise e o plano.")}

FORMATO DA RESPOSTA: devolva SOMENTE um JSON válido (sem texto antes ou depois, sem comentários), exatamente neste formato:
${JSON.stringify(exemplo, null, 2)}
(analise: 3 a 6 pontos; tarefas: no máximo 12; posts: respeitando a meta semanal.)`;
  return { text, next };
}

/** Lê a resposta colada (aceita cercas ```json e texto em volta) e valida. Lança erro legível se não for um JSON do plano. */
export function parseResposta(text: string, ctx: { next: string; networks: string[]; weeklyGoal: number }): Sugestoes {
  const clean = text.replace(/```(?:json)?/gi, "");
  const a = clean.indexOf("{"), b = clean.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("Não encontrei o JSON na resposta. Cole a resposta inteira da IA, começando em { e terminando em }.");
  let raw: unknown;
  try { raw = JSON.parse(clean.slice(a, b + 1)); } catch { throw new Error("O JSON colado está incompleto ou com erro. Peça à IA: “reenvie só o JSON, completo”."); }
  const s = sanitize(raw, ctx);
  if (s.analise.length === 0 && s.tarefas.length === 0 && s.posts.length === 0) throw new Error("A resposta não trouxe análise, tarefas nem posts válidos (confira se as datas estão no mês seguinte).");
  return s;
}
