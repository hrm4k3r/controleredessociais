// Pedido semanal para o Claude: resultado da semana → ideias de post para a semana seguinte (texto para copiar e colar, sem API).
import { FORMAT_SEP } from "./format";
import { DEFAULT_FORMATS, DEFAULT_THEMES } from "./constants";
import { audienceRows, buildReport, networkRows, resultRows, postsOfWeek, weeklyNetworkOk } from "./aggregate";
import { fmtAudPct, nonFollowers } from "./audience";
import { addDays, diaSemana, fmtData, fmtPeriodo } from "./dates";
import { datasDoMes } from "./datas-importantes";
import type { Dataset, WeeklyNote } from "./types";

const nf = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR"));
const pct = (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toFixed(1).replace(".", ",")}%`);
const fmts = (f: string | null) => (f ? f.split(FORMAT_SEP).join(" e ") : "sem formato");

/** Datas importantes (feriados e datas comerciais) que caem entre `from` e `to`. */
function datasEntre(from: string, to: string) {
  const months = [...new Set([from.slice(0, 7), to.slice(0, 7)])].map((m) => `${m}-01`);
  return months.flatMap((m) => datasDoMes(m)).filter((d) => d.date >= from && d.date <= to).sort((a, b) => a.date.localeCompare(b.date));
}

/** `week` = semana dos resultados (segunda-feira). As ideias são para a semana seguinte. */
export function buildWeeklyIdeasPrompt(ds: Dataset, clientId: string, week: string, note?: Pick<WeeklyNote, "comment" | "next_steps"> | null): string {
  const client = ds.clients.find((c) => c.id === clientId);
  if (!client) throw new Error("Cliente não encontrado.");
  const report = buildReport(ds, clientId, week, note ?? undefined);
  const next = addDays(week, 7), nextEnd = addDays(next, 6);
  const nets = ds.accounts.filter((a) => a.client_id === clientId && weeklyNetworkOk(a.network, client.name)).map((a) => a.network);
  const L: string[] = [];

  L.push(`Cliente: ${client.name}. Semana analisada: ${fmtPeriodo(week)}. Semana a planejar: ${fmtPeriodo(next)} (de ${fmtData(next)} ${diaSemana(next)} a ${fmtData(nextEnd)} ${diaSemana(nextEnd)}).`);
  L.push(`Meta: ${client.weekly_goal} post(s) por semana. Publicados na semana analisada: ${report.summary.done}.`);
  L.push(`Redes do cliente: ${nets.join(", ") || "nenhuma cadastrada"}.`);

  L.push("", "NÚMEROS POR REDE NA SEMANA ANALISADA:");
  const rows = networkRows(ds, clientId, week).filter((r) => r.hasData);
  if (!rows.length) L.push("- (sem números lançados)");
  for (const r of rows) {
    L.push(`- ${r.network}${r.monthly ? " (dado mensal)" : ""}: seguidores ${nf(r.followers)}${r.newFollowers != null ? ` (${r.newFollowers > 0 ? "+" : ""}${nf(r.newFollowers)})` : ""}, visualizações ${nf(r.views)}${r.viewsVar != null ? ` (${r.viewsVar > 0 ? "+" : ""}${pct(r.viewsVar)} vs. anterior)` : ""}, alcance ${nf(r.reach)}, interações ${nf(r.interactions)}, engajamento ${pct(r.engagement)}, cliques ${nf(r.clicks)}.${r.learning ? ` Anotação: ${r.learning}` : ""}`);
  }

  L.push("", "RESULTADO DE CADA POST (semana analisada):");
  const posts = resultRows(ds, clientId, week).filter((r) => r.result);
  if (!posts.length) L.push("- (nenhum resultado de post lançado)");
  for (const r of posts) {
    const x = r.result!;
    const bits = [
      `visualizações ${nf(x.views)}`, `alcance ${nf(x.reach)}`, `curtidas ${nf(x.likes)}`, `comentários ${nf(x.comments)}`, `compartilhamentos ${nf(x.shares)}`, `salvamentos ${nf(x.saves)}`,
      x.profile_visits != null ? `visitas ao perfil ${nf(x.profile_visits)}` : "", x.follows != null ? `novos seguidores ${nf(x.follows)}` : "",
      x.followers_pct != null ? `${String(x.followers_pct).replace(".", ",")}% das visualizações vieram de seguidores` : "", r.rate != null ? `engajamento ${pct(r.rate)}` : "",
      r.verdict ? `veredito: ${r.verdict}` : "",
    ].filter(Boolean);
    L.push(`- ${fmtData(r.post.post_date)} · ${r.network} · ${fmts(r.post.format)}${r.post.theme ? ` · ${r.post.theme}` : ""} · "${r.post.summary ?? "sem descrição"}": ${bits.join(", ")}.`);
  }

  const aud = audienceRows(ds, clientId, week);
  if (aud.length) L.push("", `QUEM VIU OS POSTS: ${aud.map((a) => `${a.network} ${fmtAudPct(a.followersPct)} seguidores / ${fmtAudPct(nonFollowers(a.followersPct))} não seguidores`).join("; ")}.`);

  if (report.comment) L.push("", `Comentário da semana: ${report.comment}`);
  if (report.nextSteps) L.push(`Próximos passos já anotados: ${report.nextSteps}`);

  const already = postsOfWeek(ds, clientId, next);
  L.push("", `POSTS JÁ PLANEJADOS PARA A SEMANA A PLANEJAR: ${already.length ? already.map((p) => `${fmtData(p.post_date)} ${fmts(p.format)} ${p.summary ?? ""}`.trim()).join(" | ") : "nenhum"}.`);

  const datas = datasEntre(next, nextEnd);
  L.push(`DATAS IMPORTANTES NA SEMANA A PLANEJAR: ${datas.length ? datas.map((d) => `${fmtData(d.date)} (${diaSemana(d.date)}) ${d.nome}`).join("; ") : "nenhuma"}.`);

  const instr = `Você é um estrategista de redes sociais de uma agência brasileira. Abaixo estão os resultados da semana de um cliente. Com base neles, sugira as ideias de post para a semana seguinte.

Regras:
- Responda em português do Brasil, direto e prático; não invente números que não estejam nos dados.
- Antes das ideias, faça uma leitura curta (3 a 5 pontos): o que funcionou, o que não funcionou e o que isso indica para a próxima semana. Use os dados por post (alcance, salvamentos, compartilhamentos, visitas ao perfil, novos seguidores, seguidores x não seguidores).
- Proponha no máximo ${client.weekly_goal} post(s) (a meta semanal), sem repetir o que já está planejado.
- Use somente estes formatos: ${DEFAULT_FORMATS.join(", ")}. Temas de referência: ${DEFAULT_THEMES.join(", ")}.
- Use somente estas redes: ${nets.join(", ") || "as redes do cliente"}.
- Use as datas importantes só se fizerem sentido para o negócio do cliente; se não souber o que ele vende, deduza pelo nome e pelos posts e diga a suposição.
- Para cada ideia, entregue: dia sugerido (dentro da semana a planejar), rede, formato, tema, a ideia em uma frase, um gancho ou título para abrir o post, uma sugestão de legenda curta e por que esse post (qual dado justifica).
- Se faltarem dados, diga isso com honestidade em vez de forçar conclusões.`;

  return `${instr}\n\n${L.join("\n")}\n\nGere a leitura da semana e as ideias de post.`;
}
