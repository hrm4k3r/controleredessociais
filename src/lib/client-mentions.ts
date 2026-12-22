/** Nomes de outros clientes citados no texto (pela palavra que só aquele cliente tem), para avisar de troca de cliente. */
export function outrosCitados(outros: string[], textos: string[]): string[] {
  const txt = textos.join("\n").toLowerCase();
  const words = (n: string) => n.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
  const count = new Map<string, number>();
  for (const n of outros) for (const w of new Set(words(n))) count.set(w, (count.get(w) ?? 0) + 1);
  return outros.filter((n) => txt.includes(n.toLowerCase()) || words(n).some((w) => count.get(w) === 1 && txt.includes(w)));
}
