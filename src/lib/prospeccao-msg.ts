// Prospecção: análise de cada contato e mensagem pronta de WhatsApp (pontos positivos, pontos de melhora e convite ao Mestre Já).
import type { ProspectInput } from "./prospeccao";

/** Quem assina a mensagem e onde o profissional se cadastra. Ajuste aqui se mudar. */
export const SENDER = { name: "Hebert", brand: "Rixxer" };
export const MESTREJA_URL = "https://www.mestreja.com.br/#/cadastro";

type Fit = "sim" | "talvez" | "fora";
export const FIT_LABEL: Record<Fit, string> = {
  sim: "Combina com o Mestre Já",
  talvez: "Pode combinar com o Mestre Já",
  fora: "Fora do perfil do Mestre Já",
};

type Src = Pick<ProspectInput, "name" | "address" | "rating" | "reviews" | "phone" | "instagram" | "website" | "kind" | "strengths" | "weaknesses" | "presence" | "responds_reviews">;
export type Analysis = { fit: Fit; positives: string[]; improvements: string[]; approach: string };

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const rate = (n: number) => n.toFixed(1).replace(".", ",");
/** Nota só vira elogio com avaliações suficientes (5+) e nota 4 ou mais. */
const praised = (p: Pick<Src, "rating" | "reviews">) => p.rating != null && p.rating >= 4 && (p.reviews ?? 0) >= 5;
const join = (a: string[]) => (a.length <= 1 ? (a[0] ?? "") : `${a.slice(0, -1).join(", ")} e ${a[a.length - 1]}`);

/** O app atende morador que contrata eletricista, encanador, pintor, reparos e montagem. Oficina, loja e restaurante ficam de fora. */
export function fitOf(p: Pick<Src, "kind" | "name">): Fit {
  const t = `${p.kind ?? ""} ${p.name}`.toLowerCase();
  if (/auto ?el[eé]tric|autoel|automotiv|autom[oó]vel|lanternagem|funilaria|martelinho|lava.?r[aá]pido|mec[aâ]nica|\bloja\b|loca[cç][aã]o|restaurante|churrascaria|cafeteria|pizzaria|emp[oó]rio|ateli[eê]|galeria|m[aá]quinas|ar.condicionado|repintura/.test(t)) return "fora";
  if (/engenharia|projetos/.test(t)) return "talvez";
  if (/eletricista|encanador|hidr[aá]ulic|pintor|pintora|pintura|gesso|drywall|reparo|marido de alugu|montagem|desentup|fossa|instala[cç][oõ]es? el[eé]tric/.test(t)) return "sim";
  if (/manuten[cç][aã]o predial|presta[cç][aã]o de servi[cç]os/.test(t)) return "talvez";
  return "fora";
}

const JUNK = /^(—|-|nota \d|tem |[uú]nica|avaliado|chamad[ao]|recomendad|oferece|\d+ notas)/i;
/** Itens separados por vírgula fora de parênteses. */
const splitItems = (s: string) => {
  const out: string[] = []; let cur = "", depth = 0;
  for (const ch of s) {
    if (ch === "(") depth++; else if (ch === ")") depth = Math.max(0, depth - 1);
    if ((ch === "," || ch === ";") && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
};

function positivesOf(p: Src): string[] {
  const out: string[] = [];
  if (praised(p)) out.push(`nota ${rate(p.rating!)} no Google com ${p.reviews} avaliações`);
  const items = splitItems(p.strengths ?? "").filter((x) => !JUNK.test(x) && x.length <= 48).slice(0, 3).map(lower);
  return [...out, ...items.map((x) => `clientes destacam: ${x}`)];
}

function improvementsOf(p: Src): string[] {
  const out: string[] = [];
  const n = p.reviews ?? 0;
  const w = p.weaknesses ?? "";
  if (n === 0) out.push("o perfil ainda não tem avaliações no Google; pedir avaliação a quem já foi atendido dá muita confiança a quem pesquisa");
  else if (n < 10) out.push(`${n === 1 ? "só 1 avaliação" : `só ${n} avaliações`} no Google; com um jeito simples de pedir avaliação aos clientes, o perfil ganha mais confiança`);
  if (/localiza|endere[cç]o|n[aã]o est[aá] mais|sem n[uú]mero/i.test(w) || /plus code|sem rua|sem n[uú]mero/i.test(p.address ?? "")) out.push("endereço e localização do perfil mais claros para o cliente achar você");
  if (/categoria/i.test(w)) out.push("categoria do perfil ajustada para aparecer na busca certa");
  if (p.responds_reviews === "nao" && n >= 5) out.push("responder as avaliações dos clientes (mostra atenção e melhora o perfil)");
  if (!p.instagram) out.push("um Instagram para mostrar o seu trabalho (fotos e vídeos do seu trabalho)");
  else if (p.presence === "fraco") out.push("mais movimento no Instagram, com fotos dos serviços e posts regulares");
  if (!p.website) out.push("uma página simples com serviços e contato, para quem pesquisa na internet");
  return out;
}

export function analyze(p: Src): Analysis {
  const fit = fitOf(p);
  const kind = p.phone && p.phone.replace(/\D/g, "").length === 11 && p.phone.replace(/\D/g, "")[2] === "9" ? "celular" : "fixo";
  const approach = [
    kind === "celular" ? "Chamar no WhatsApp." : "Telefone fixo: ligar e pedir o WhatsApp; a mensagem serve de roteiro.",
    fit === "fora" ? "Fora do perfil do app: use a mensagem só para falar de presença digital, ou descarte." : fit === "talvez" ? "Confirme se atende moradores antes de falar do app." : "",
    (p.reviews ?? 0) === 0 ? "Perfil novo: o ganho mais claro é conseguir as primeiras avaliações." : "",
    (p.reviews ?? 0) >= 10 && (p.rating ?? 0) >= 4.5 ? "Bem avaliado: um bom nome para abrir o Mestre Já com moradores." : "",
  ].filter(Boolean).join(" ");
  return { fit, positives: positivesOf(p), improvements: improvementsOf(p).slice(0, 3), approach };
}

const specialty = (kind: string | null) => {
  const k = (kind ?? "").toLowerCase();
  return /el[eé]tric/.test(k) ? "eletricista" : /encan|hidr|fossa|desentup/.test(k) ? "encanador" : /pint|gesso/.test(k) ? "pintor" : "profissional";
};

/** Mensagem pronta para WhatsApp. */
export function buildMessage(p: Src): string {
  const a = analyze(p);
  const pos = p.strengths ? splitItems(p.strengths).filter((x) => !JUNK.test(x) && x.length <= 48).slice(0, 3).map(lower) : [];
  const nota = praised(p) ? `nota ${rate(p.rating!)} com ${p.reviews} avaliações` : "";
  const name = p.name.replace(/\s*\((an[uú]ncio patrocinado)\)\s*/i, "").trim();
  let open: string;
  if (nota && pos.length) open = `Vi o perfil de *${name}* no Google e gostei do que os clientes dizem: ${nota}, com destaque para ${join(pos)}.`;
  else if (pos.length) open = `Vi o perfil de *${name}* no Google e gostei do que os clientes destacam: ${join(pos)}.`;
  else if (nota) open = `Vi o perfil de *${name}* no Google e gostei da avaliação: ${nota}.`;
  else open = `Vi o perfil de *${name}* no Google e queria ajudar o seu trabalho a ser mais encontrado.`;

  const imp = a.improvements.length ? a.improvements : ["completar o perfil do Google com fotos, horário e serviços para aparecer mais nas buscas"];
  const lines = [
    `Olá, tudo bem? Aqui é o ${SENDER.name}, da ${SENDER.brand}.`, "",
    open, "",
    "Olhando o perfil, vejo alguns pontos que dá para melhorar e trazer mais clientes:",
    ...imp.map((x) => `• ${x}`), "",
  ];
  if (a.fit === "fora") {
    lines.push(`Podemos ajudar a melhorar isso! Cuidamos da presença digital de negócios de São Lourenço. Se quiser, te explico como funciona numa conversa rápida.`);
  } else {
    lines.push(
      "Podemos ajudar a melhorar isso! E uma outra opção que pode ser boa para você é o cadastro no *Mestre Já*: estamos reunindo os profissionais de São Lourenço nesse app, e isso dá visibilidade ao seu trabalho.",
      "",
      `Os moradores encontram ${specialty(p.kind) === "profissional" ? "eletricista, encanador, pintor e outros serviços" : `${specialty(p.kind)} e outros serviços`} e pedem atendimento direto pelo celular, vendo a nota e as avaliações reais de cada profissional. Para o morador é grátis, e você passa a ser encontrado por quem está procurando o seu serviço na hora.`,
      ...(a.fit === "talvez" ? ["Se vocês também atendem residências, é uma boa vitrine."] : []),
      "", `Quer fazer o seu cadastro? É rápido: ${MESTREJA_URL}`,
    );
  }
  return lines.join("\n");
}
