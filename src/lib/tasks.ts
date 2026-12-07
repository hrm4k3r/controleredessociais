export const TASK_COLUMNS = [
  { id: "a_fazer", label: "A fazer" },
  { id: "em_andamento", label: "Em andamento" },
  { id: "revisao", label: "Em revisão" },
  { id: "concluido", label: "Concluído" },
] as const;
export type TaskStatus = (typeof TASK_COLUMNS)[number]["id"];
export const isTaskStatus = (v: string): v is TaskStatus => TASK_COLUMNS.some((c) => c.id === v);

export type Task = {
  id: string; client_id: string | null; title: string; notes: string | null;
  status: TaskStatus; due_date: string | null; week_start: string; position: number; post_id: string | null;
  created_by: string | null; completed_by: string | null; created_at: string;
  format: string | null; theme: string | null; networks: string[];
  /** Hora em que foi para "Em andamento" / para "Em revisão" (preenchidas ao mover o cartão). */
  started_at: string | null; finished_at: string | null;
  /** Pomodoros concluídos e minutos de foco acumulados neste cartão. */
  pomodoros?: number; focus_minutes?: number;
  /** O que o cliente respondeu à solicitação (anotado abaixo das anotações). */
  client_reply?: string | null;
};

/** Resultado da geração automática do post "Planejado" ao concluir um cartão. */
export type PostSync = { started_at: string | null; finished_at: string | null; completed_by: string | null; post_id: string | null; state: "created" | "exists" | "no_client" | "na" };

/** Posição para inserir `index` numa lista ordenada de posições (sem o cartão movido). */
export function positionAt(positions: number[], index: number): number {
  const prev = positions[index - 1];
  const next = positions[index];
  if (prev == null && next == null) return 1000;
  if (prev == null) return next - 1000;
  if (next == null) return prev + 1000;
  return (prev + next) / 2;
}

/** "1h15", "45min", "2h" entre dois instantes ISO; "" se faltar algum ou o fim for anterior ao início. */
export function durationLabel(start: string | null, end: string | null): string {
  if (!start || !end) return "";
  const min = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000);
  if (!Number.isFinite(min) || min < 0) return "";
  const h = Math.floor(min / 60), m = min % 60;
  return h === 0 ? `${m}min` : m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

/** Urgência pelo prazo: "late" (atrasado ou vence hoje) = vermelho; "soon" (amanhã ou depois) = amarelo; "ok" (3+ dias) = verde. Sem prazo ou concluído: null. */
export type Urgency = "late" | "soon" | "ok";
export function urgencyOf(due: string | null, status: string, today: string, addDays: (iso: string, n: number) => string): Urgency | null {
  if (!due || status === "concluido") return null;
  if (due <= today) return "late";
  if (due <= addDays(today, 2)) return "soon";
  return "ok";
}
/** Ordem do quadro: prazo mais próximo primeiro; sem prazo por último; empate pela posição. */
export const byDue = (a: Pick<Task, "due_date" | "position">, b: Pick<Task, "due_date" | "position">) =>
  (a.due_date ?? "9999-99-99").localeCompare(b.due_date ?? "9999-99-99") || a.position - b.position;
