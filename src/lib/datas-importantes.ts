import { addDays } from "./dates";

export type DataImportante = { date: string; nome: string; tipo: "feriado" | "comercial" };

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const dow = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };

/** Domingo de Páscoa (algoritmo de Gauss/Meeus). */
export function pascoa(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(y, month, day);
}
/** n-ésimo (1..) dia da semana `wd` (0=dom) do mês. */
const nth = (y: number, m: number, wd: number, n: number) => {
  const first = dow(iso(y, m, 1));
  return iso(y, m, 1 + ((wd - first + 7) % 7) + (n - 1) * 7);
};

/** Datas que costumam render conteúdo (feriados nacionais e datas comerciais do Brasil) em um ano. */
export function datasDoAno(y: number): DataImportante[] {
  const p = pascoa(y);
  const f = (date: string, nome: string, tipo: DataImportante["tipo"]): DataImportante => ({ date, nome, tipo });
  const blackFriday = addDays(nth(y, 11, 4, 4), 1); // sexta depois da 4ª quinta de novembro
  return [
    f(iso(y, 1, 1), "Ano Novo", "feriado"),
    f(addDays(p, -48), "Segunda de Carnaval", "feriado"), f(addDays(p, -47), "Terça de Carnaval", "feriado"),
    f(iso(y, 3, 8), "Dia Internacional da Mulher", "comercial"),
    f(iso(y, 3, 15), "Dia do Consumidor", "comercial"),
    f(addDays(p, -2), "Sexta-feira Santa", "feriado"), f(p, "Páscoa", "comercial"),
    f(iso(y, 4, 21), "Tiradentes", "feriado"),
    f(iso(y, 5, 1), "Dia do Trabalhador", "feriado"),
    f(nth(y, 5, 0, 2), "Dia das Mães", "comercial"),
    f(addDays(p, 60), "Corpus Christi", "feriado"),
    f(iso(y, 6, 12), "Dia dos Namorados", "comercial"),
    f(iso(y, 7, 20), "Dia do Amigo", "comercial"),
    f(nth(y, 8, 0, 2), "Dia dos Pais", "comercial"),
    f(iso(y, 9, 7), "Independência do Brasil", "feriado"),
    f(iso(y, 9, 15), "Dia do Cliente", "comercial"),
    f(iso(y, 10, 12), "Nossa Senhora Aparecida / Dia das Crianças", "feriado"),
    f(iso(y, 10, 15), "Dia do Professor", "comercial"),
    f(iso(y, 10, 31), "Halloween", "comercial"),
    f(iso(y, 11, 2), "Finados", "feriado"),
    f(iso(y, 11, 15), "Proclamação da República", "feriado"),
    f(iso(y, 11, 20), "Consciência Negra", "feriado"),
    f(blackFriday, "Black Friday", "comercial"), f(addDays(blackFriday, 3), "Cyber Monday", "comercial"),
    f(iso(y, 12, 24), "Véspera de Natal", "comercial"), f(iso(y, 12, 25), "Natal", "feriado"),
    f(iso(y, 12, 31), "Réveillon", "comercial"),
  ];
}

/** Datas do mês `month` (aaaa-mm-01), em ordem. */
export function datasDoMes(month: string): DataImportante[] {
  const y = Number(month.slice(0, 4));
  return datasDoAno(y).filter((d) => d.date.slice(0, 7) === month.slice(0, 7)).sort((a, b) => a.date.localeCompare(b.date));
}
