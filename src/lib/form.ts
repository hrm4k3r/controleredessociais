/** Converte campo numérico do formulário: vazio -> null; aceita "1.234" e "1,5". Inteiro >= 0. */
export function intField(v: FormDataEntryValue | null | undefined): number | null {
  const s = String(v ?? "").trim().replace(/\./g, "").replace(",", ".");
  if (s === "") return null;
  const n = Math.round(Number(s));
  return Number.isFinite(n) && n >= 0 ? n : null;
}
/** Porcentagem com uma casa decimal (aceita vírgula ou ponto): "86,7" -> 86.7; fora de 0-100 ou inválido -> null. */
export function pctField(v: FormDataEntryValue | null | undefined): number | null {
  const s = String(v ?? "").trim().replace("%", "").replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.min(100, Math.round(n * 10) / 10) : null;
}
export function moneyField(v: FormDataEntryValue | null | undefined): number | null {
  const s = String(v ?? "").trim().replace(/[R$\s]/g, "");
  if (s === "") return null;
  const norm = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(norm);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
export const textField = (v: FormDataEntryValue | null | undefined): string | null => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};
