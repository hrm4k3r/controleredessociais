// Prospecção: leitura do CSV levantado (Google Meu Negócio etc.), normalização e classificação por cor.

export type Color = "verde" | "amarelo" | "vermelho";
export const STATUSES = [
  { id: "novo", label: "Novo" },
  { id: "contatado", label: "Contatado" },
  { id: "respondeu", label: "Respondeu" },
  { id: "reuniao", label: "Reunião marcada" },
  { id: "fechado", label: "Fechado" },
  { id: "descartado", label: "Descartado" },
] as const;
export type Status = (typeof STATUSES)[number]["id"];
export const isStatus = (v: unknown): v is Status => STATUSES.some((s) => s.id === v);

export type ProspectInput = {
  name: string; address: string | null; neighborhood: string | null; rating: number | null; reviews: number | null;
  phone: string | null; instagram: string | null; facebook: string | null; website: string | null;
  kind: string | null; audience: string | null; strengths: string | null; weaknesses: string | null;
  presence: "fraco" | "medio" | "forte" | null; responds_reviews: "sim" | "nao" | "sem" | null;
};

/* ---------------- CSV ---------------- */

/** Lê CSV com aspas ("" escapa aspas), quebras de linha dentro de aspas e delimitador ; , ou tab (detectado na 1ª linha). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const delim = count(";") >= count(",") && count(";") >= count("\t") ? ";" : count("\t") > count(",") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const EMPTY = new Set(["", "-", "—", "nao informado", "nao", "n a", "na", "nenhum", "nenhuma"]);
const clean = (s: string | undefined) => { const v = (s ?? "").trim(); return EMPTY.has(norm(v)) ? null : v; };

// cabeçalho normalizado -> campo (o primeiro padrão que bater vale)
const HEADERS: [RegExp, string][] = [
  [/^(nome|empresa|nome da empresa)/, "name"],
  [/^endereco/, "address"],
  [/^bairro/, "neighborhood"],
  [/^nota/, "rating"],
  [/^(numero de avaliacoes|avaliacoes|qtd avaliacoes)/, "reviews"],
  [/^(telefone|fone|celular)/, "phone"],
  [/^whats/, "whatsapp"],
  [/^instagram/, "instagram"],
  [/^(site|website)/, "website"],
  [/^tipo/, "kind"],
  [/^publico/, "audience"],
  [/^pontos fortes/, "strengths"],
  [/^pontos fracos/, "weaknesses"],
  [/^presenca digital/, "presence"],
  [/^responde/, "responds"],
];

const URL_RE = /https?:\/\/[^\s)"']+/gi;
const urlsOf = (s: string | undefined) => (s ?? "").match(URL_RE) ?? [];
const PHONE_RE = /\(?\b\d{2}\)?\s*9?\d{4}[-\s]?\d{4}\b/;

export function phoneOf(raw: string | undefined): string | null {
  const m = (raw ?? "").match(PHONE_RE);
  if (!m) return null;
  const d = m[0].replace(/\D/g, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
}
/** Celular (9 dígitos começando com 9) = tem WhatsApp provável; fixo = só ligação. */
export const phoneKind = (phone: string | null): "celular" | "fixo" | null => {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length === 11 && d[2] === "9" ? "celular" : d.length >= 10 ? "fixo" : null;
};
export const whatsappLink = (phone: string | null, text?: string) => {
  const d = (phone ?? "").replace(/\D/g, "");
  return phoneKind(phone) === "celular" ? `https://wa.me/55${d}${text ? `?text=${encodeURIComponent(text)}` : ""}` : null;
};
export const telLink = (phone: string | null) => (phone ? `tel:+55${phone.replace(/\D/g, "")}` : null);

export type ParseResult = { rows: ProspectInput[]; skipped: number; error?: string };

/** Converte as linhas do CSV (primeira linha = cabeçalho) em contatos normalizados. */
export function parseProspects(text: string): ParseResult {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], skipped: 0, error: "O arquivo está vazio ou só tem o cabeçalho." };
  const idx: Record<string, number> = {};
  table[0].forEach((h, i) => { const n = norm(h); for (const [re, key] of HEADERS) if (re.test(n) && idx[key] == null) { idx[key] = i; break; } });
  if (idx.name == null) return { rows: [], skipped: 0, error: "Não achei a coluna do nome da empresa (esperado: \"Nome da empresa\")." };
  const get = (r: string[], k: string) => (idx[k] != null ? r[idx[k]] : undefined);
  const rows: ProspectInput[] = [];
  let skipped = 0;
  for (const r of table.slice(1)) {
    const name = clean(get(r, "name"));
    if (!name) { skipped++; continue; }
    // Instagram/Facebook podem vir em qualquer coluna de link (instagram, site).
    const links = [...urlsOf(get(r, "instagram")), ...urlsOf(get(r, "website"))];
    const instagram = links.find((u) => /instagram\.com/i.test(u)) ?? null;
    const facebook = links.find((u) => /facebook\.com|fb\.com/i.test(u)) ?? null;
    const website = links.find((u) => !/instagram\.com|facebook\.com|fb\.com/i.test(u)) ?? null;
    const ratingRaw = norm(get(r, "rating") ?? "");
    const rating = /^\d+( \d+)?$/.test(ratingRaw) ? Math.min(5, Number(ratingRaw.replace(" ", "."))) : null;
    const reviewsN = Number(String(get(r, "reviews") ?? "").replace(/\D/g, ""));
    const pres = norm(get(r, "presence") ?? "");
    const resp = norm(get(r, "responds") ?? "");
    rows.push({
      name,
      address: clean(get(r, "address")), neighborhood: clean(get(r, "neighborhood")),
      rating, reviews: get(r, "reviews") != null && /\d/.test(get(r, "reviews") ?? "") && Number.isFinite(reviewsN) ? reviewsN : null,
      phone: phoneOf(get(r, "phone")) ?? phoneOf(get(r, "whatsapp")),
      instagram, facebook, website,
      kind: clean(get(r, "kind")), audience: clean(get(r, "audience")), strengths: clean(get(r, "strengths")), weaknesses: clean(get(r, "weaknesses")),
      presence: pres.startsWith("fraco") ? "fraco" : pres.startsWith("medi") ? "medio" : pres.startsWith("forte") ? "forte" : null,
      responds_reviews: resp.startsWith("sim") ? "sim" : resp.startsWith("sem") ? "sem" : resp.startsWith("nao") ? "nao" : null,
    });
  }
  return { rows, skipped };
}

/** Chave para não duplicar ao reimportar: nome normalizado + dígitos do telefone. */
export const dedupeKey = (name: string, phone: string | null) => `${norm(name)}|${(phone ?? "").replace(/\D/g, "")}`;

/** Nome da lista a partir do arquivo: "prospeccao_eletricistas_sao_lourenco.csv" -> "Eletricistas São Lourenço" (sem acento restaurado: só capitaliza). */
export function listNameFromFile(file: string): string {
  const base = file.replace(/\.[^.]+$/, "").replace(/^prospeccao[_\s-]*/i, "").replace(/[_-]+/g, " ").trim();
  return base ? base.replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : "Geral";
}

/* ---------------- Classificação ---------------- */

export type Scored = { color: Color; score: number; reasons: string[] };
type Scorable = Pick<ProspectInput, "phone" | "instagram" | "website" | "presence" | "responds_reviews" | "weaknesses" | "reviews">;

/**
 * Verde = melhor para abordar agora; amarelo = vale tentar; vermelho = baixa prioridade.
 * Pontos: dá para chamar no WhatsApp (celular) +3 (só fixo +1; sem telefone = vermelho); presença digital fraca +3 (média +1);
 * sem Instagram +1; sem site próprio +1; não responde avaliações +1. Cadastro com dado errado (apontado nos pontos fracos) = vermelho direto.
 * Verde: 7+ pontos e celular. Amarelo: 4 a 6 (ou 7+ só com fixo). Vermelho: até 3.
 */
export function classify(p: Scorable): Scored {
  const reasons: string[] = [];
  const kind = phoneKind(p.phone);
  if (!kind) return { color: "vermelho", score: 0, reasons: ["sem telefone para contato"] };
  let score = 0;
  if (kind === "celular") { score += 3; reasons.push("tem celular/WhatsApp (+3)"); } else { score += 1; reasons.push("só telefone fixo (+1)"); }
  if (p.presence === "fraco") { score += 3; reasons.push("presença digital fraca (+3)"); }
  else if (p.presence === "medio") { score += 1; reasons.push("presença digital média (+1)"); }
  else if (p.presence === "forte") reasons.push("presença digital forte (0)");
  if (!p.instagram) { score += 1; reasons.push("sem Instagram (+1)"); }
  if (!p.website) { score += 1; reasons.push("sem site próprio (+1)"); }
  if (p.responds_reviews === "nao") { score += 1; reasons.push("não responde avaliações (+1)"); }
  // Contato que o próprio Google aponta como errado/desatualizado: não adianta abordar.
  if (hasWrongData(p.weaknesses)) return { color: "vermelho", score, reasons: [...reasons, "cadastro com dado errado: contato não confiável"] };
  const color: Color = score >= 7 && kind === "celular" ? "verde" : score >= 4 ? "amarelo" : "vermelho";
  return { color, score, reasons };
}

/** Pontos fracos que dizem que o telefone/endereço do cadastro está errado ou desatualizado. */
export const hasWrongData = (weaknesses: string | null | undefined) => /n[uú]mero n[aã]o [eé]|desatualizad|errad|n[aã]o est[aá] mais nesse/i.test(weaknesses ?? "");

export const COLOR_ORDER: Record<Color, number> = { verde: 0, amarelo: 1, vermelho: 2 };
export const COLOR_LABEL: Record<Color, string> = { verde: "Verde", amarelo: "Amarelo", vermelho: "Vermelho" };
