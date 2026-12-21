/** Rotina diária de engajamento: o que contar por cliente e por dia. */
export const FIELDS = ["comments", "groups", "replies", "dms"] as const;
export type EngField = (typeof FIELDS)[number];
export const isField = (v: unknown): v is EngField => typeof v === "string" && (FIELDS as readonly string[]).includes(v);

export type EngRow = { client_id: string; day: string; comments: number; groups: number; replies: number; dms: number; notes: string | null };

/** Metas diárias. Só os comentários decidem se o dia foi cumprido; as demais são acompanhamento (null = sem meta). */
export const TARGETS: Record<EngField, number | null> = { comments: 8, groups: 2, replies: null, dms: null };

export const LABELS: Record<EngField, { title: string; hint: string }> = {
  comments: { title: "Comentários em outros perfis", hint: "De 1 a 2 frases que acrescentam algo. Perfis locais e do seu nicho, de preferência nos primeiros minutos do post." },
  groups: { title: "Grupos do Facebook", hint: "Só grupos que permitem divulgação. Envie o vídeo ou a imagem direto, não só o link, e participe do grupo." },
  replies: { title: "Respostas aos comentários", hint: "Responder todos os comentários dos nossos posts, de preferência na primeira hora." },
  dms: { title: "Mensagens respondidas", hint: "Direct e WhatsApp: responda quem interagiu." },
};

export const dayDone = (r?: Pick<EngRow, "comments"> | null) => (r?.comments ?? 0) >= (TARGETS.comments ?? 0);

export type WeekSummary = { comments: number; groups: number; replies: number; dms: number; daysDone: number };

/** Totais da semana de um cliente e quantos dias bateram a meta de comentários. */
export function weekSummary(rows: EngRow[], clientId: string): WeekSummary {
  const s: WeekSummary = { comments: 0, groups: 0, replies: 0, dms: 0, daysDone: 0 };
  for (const r of rows) {
    if (r.client_id !== clientId) continue;
    s.comments += r.comments; s.groups += r.groups; s.replies += r.replies; s.dms += r.dms;
    if (dayDone(r)) s.daysDone++;
  }
  return s;
}

/** Limpa o @ digitado ou colado (aceita link do Instagram). */
export function cleanHandle(raw: string): string {
  const s = raw.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").split(/[/?#\s]/)[0].replace(/^@+/, "").toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(s) ? s : "";
}
