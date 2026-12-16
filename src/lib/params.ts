import { currentWeekStart, isValidISO, lastClosedWeekStart, todayISO, weekStart } from "./dates";

type SP = Record<string, string | string[] | undefined>;
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Lê ?semana=YYYY-MM-DD (qualquer dia) e normaliza para a segunda-feira. Padrão: semana atual. */
export function weekParam(sp: SP, key = "semana"): string {
  const v = one(sp[key]);
  return isValidISO(v) ? weekStart(v) : currentWeekStart();
}
export const ok = (sp: SP) => one(sp.ok) != null;

/**
 * Semana padrão das telas de RESULTADO (métricas, resultados, relatório, analytics): os números são da semana que acabou de fechar.
 * Na segunda e na terça, quem lança/revê os números está falando da semana passada, então o padrão é ela; depois, a atual.
 */
export function resultWeekParam(sp: SP, key = "semana", now?: Date): string {
  const v = one(sp[key]);
  if (isValidISO(v)) return weekStart(v);
  const dow = (new Date(`${todayISO(now)}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = segunda
  return dow <= 1 ? lastClosedWeekStart(now) : currentWeekStart(now);
}

/** Endereço de volta para a lista de Postagens (semana e cliente filtrados). Só aceita /postagens?...; qualquer outra coisa vira null. */
export function safePostagensBack(v: unknown): string | null {
  const s = typeof v === "string" ? v : "";
  return /^\/postagens(\?[A-Za-z0-9=&%_.-]*)?$/.test(s) ? s : null;
}
