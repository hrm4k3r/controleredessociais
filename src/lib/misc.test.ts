import { afterEach, describe, expect, it } from "vitest";
import { toCsv } from "./export";
import { buildEmail, emailMode } from "./email";
import { intField, moneyField } from "./form";

describe("export CSV", () => {
  it("BOM, separador ; e vírgula decimal; neutraliza fórmulas", () => {
    const csv = toCsv({ name: "x", headers: ["A", "B"], rows: [["=1+1 cmd", 0.1234], ["a;b", null]] });
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("'=1+1 cmd;0,1234");
    expect(csv).toContain('"a;b";');
  });
});

describe("formulário", () => {
  it("números", () => {
    expect(intField("1.234")).toBe(1234);
    expect(intField("")).toBeNull();
    expect(intField("-3")).toBeNull();
    expect(moneyField("R$ 1.250,50")).toBe(1250.5);
    expect(moneyField("300")).toBe(300);
  });
});

describe("e-mail", () => {
  const old = { ...process.env };
  afterEach(() => { process.env = { ...old }; });
  it("sem EMAIL_MODE=live fica em modo teste (nunca envia)", () => {
    delete process.env.EMAIL_MODE;
    process.env.RESEND_API_KEY = "x"; process.env.EMAIL_FROM = "a@b.c";
    expect(emailMode().mode).toBe("test");
    process.env.EMAIL_MODE = "live";
    expect(emailMode().mode).toBe("live");
    delete process.env.RESEND_API_KEY;
    expect(emailMode().mode).toBe("test");
  });
  it("corpo com link e período, nome escapado", () => {
    const m = buildEmail("A <b> & Cia", "2026-11-16", "https://x.com/r/abc");
    expect(m.subject).toContain("16/11 a 22/11/2026");
    expect(m.html).toContain("https://x.com/r/abc");
    expect(m.html).not.toContain("<b> &");
  });
});

import { canAssign, canManageTarget, canSeeFinance } from "./roles";
describe("papéis", () => {
  it("só owner/admin veem o financeiro", () => {
    expect(canSeeFinance("owner")).toBe(true);
    expect(canSeeFinance("admin")).toBe(true);
    expect(canSeeFinance("colaborador")).toBe(false);
    expect(canSeeFinance(null)).toBe(false);
  });
  it("gestão de usuários", () => {
    expect(canManageTarget("owner", "colaborador")).toBe(true);
    expect(canManageTarget("owner", "owner")).toBe(false);
    expect(canManageTarget("admin", "admin")).toBe(false);
    expect(canManageTarget("admin", "colaborador")).toBe(true);
    expect(canManageTarget("colaborador", "colaborador")).toBe(false);
    expect(canAssign("admin", "admin")).toBe(false);
    expect(canAssign("owner", "admin")).toBe(true);
    expect(canAssign("owner", "owner")).toBe(false);
  });
});

import { positionAt } from "./tasks";
describe("kanban", () => {
  it("calcula a posição de inserção", () => {
    expect(positionAt([], 0)).toBe(1000);
    expect(positionAt([1000, 2000], 0)).toBe(0);
    expect(positionAt([1000, 2000], 1)).toBe(1500);
    expect(positionAt([1000, 2000], 2)).toBe(3000);
  });
});

import { effectiveModules, parseModules } from "./modules";
import { parseHours, progress, isLate } from "./dev";
describe("módulos", () => {
  it("parseModules ignora valores inválidos", () => {
    expect(parseModules(["social", "x", "dev", "dev"])).toEqual(["social", "dev"]);
    expect(parseModules("social, dev")).toEqual(["social", "dev"]);
    expect(parseModules(null)).toEqual([]);
  });
  it("acesso efetivo = contratado ∩ liberado ao usuário", () => {
    const org = ["social", "dev"];
    expect(effectiveModules({ org, member: null, role: "colaborador" })).toEqual(["social", "dev"]);
    expect(effectiveModules({ org, member: ["dev"], role: "colaborador" })).toEqual(["dev"]);
    expect(effectiveModules({ org, member: ["dev"], role: "owner" })).toEqual(["social", "dev"]);
    expect(effectiveModules({ org: ["social"], member: ["dev", "social"], role: "admin" })).toEqual(["social"]);
    expect(effectiveModules({ org, member: null, role: "owner", env: "dev" })).toEqual(["dev"]);
    expect(effectiveModules({ org, member: [], role: "colaborador" })).toEqual([]);
  });
});
describe("projetos de software", () => {
  it("progresso", () => {
    expect(progress([])).toEqual({ done: 0, total: 0, open: 0, pct: 0 });
    expect(progress([{ status: "concluido" }, { status: "a_fazer" }, { status: "teste" }, { status: "concluido" }]).pct).toBe(50);
  });
  it("horas", () => {
    expect(parseHours("1,5")).toBe(1.5);
    expect(parseHours("1:30")).toBe(1.5);
    expect(parseHours("0")).toBeNull();
    expect(parseHours("25")).toBeNull();
    expect(parseHours("abc")).toBeNull();
  });
  it("atraso", () => {
    expect(isLate("2026-11-01", "a_fazer", "2026-11-18")).toBe(true);
    expect(isLate("2026-11-01", "concluido", "2026-11-18")).toBe(false);
    expect(isLate(null, "a_fazer", "2026-11-18")).toBe(false);
  });
});

import { balances, contractEntries, forecast, pending, realized, splitAmount, statusOf, type Entry } from "./caixa";
import { addMonthsKeepDay, monthEnd } from "./dates";
const E = (p: Partial<Entry>): Entry => ({ id: "x", kind: "entrada", description: "d", amount: 100, due_date: "2026-11-10", paid_date: null, account_id: "a", category_id: null, client_id: null, notes: null, group_id: null, installment: null, installments: null, created_by: null, ...p });
describe("caixa", () => {
  it("status", () => {
    expect(statusOf({ paid_date: "2026-11-01", due_date: "2026-10-01" }, "2026-11-18")).toBe("pago");
    expect(statusOf({ paid_date: null, due_date: "2026-11-10" }, "2026-11-18")).toBe("atrasado");
    expect(statusOf({ paid_date: null, due_date: "2026-11-20" }, "2026-11-18")).toBe("pendente");
  });
  it("saldo, realizado, previsto e pendentes", () => {
    const acc = [{ id: "a", name: "A", kind: "banco", opening_balance: 1000, active: true, sort: 0 }];
    const es = [E({ paid_date: "2026-11-05", amount: 500 }), E({ kind: "saida", paid_date: "2026-11-06", amount: 200 }), E({ kind: "saida", amount: 50, due_date: "2026-11-02" }), E({ amount: 300, due_date: "2026-12-01" })];
    expect(balances(acc, es, "2026-11-18").get("a")).toBe(1300);
    expect(realized(es, "2026-11-01")).toEqual({ entradas: 500, saidas: 200, resultado: 300 });
    expect(forecast(es, "2026-11-01")).toEqual({ entradas: 500, saidas: 250, resultado: 250 });
    expect(pending(es, "saida", "2026-11-18")).toEqual({ total: 50, overdue: 50 });
    expect(pending(es, "entrada", "2026-11-18")).toEqual({ total: 300, overdue: 0 });
  });
  it("parcelas e datas", () => {
    expect(splitAmount(100, 3)).toEqual([33.33, 33.33, 33.34]);
    expect(splitAmount(100, 3).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 2);
    expect(addMonthsKeepDay("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsKeepDay("2026-11-15", 3)).toBe("2027-02-15");
    expect(monthEnd("2026-02-10")).toBe("2026-02-28");
  });
});

describe("contratos no caixa", () => {
  it("gera mensalidades, parcial e meses futuros", () => {
    const cl = [{ id: "c1", name: "Cliente", monthly_amount: 500, due_day: 10 }];
    const pay = [{ client_id: "c1", ref_month: "2026-12-01", amount_due: null, paid_date: "2026-12-08", paid_amount: 300, notes: null }];
    const es = contractEntries(cl, pay, "2026-12-18", "acc");
    const dez = es.filter((e) => e.due_date.startsWith("2026-12"));
    expect(dez.map((e) => [e.amount, e.paid_date])).toEqual([[300, "2026-12-08"], [200, null]]);
    expect(es.some((e) => e.due_date === "2027-03-10")).toBe(true);
    expect(es.every((e) => e.source === "contrato" && e.account_id === "acc")).toBe(true);
    expect(realized(es, "2026-12-01").entradas).toBe(300);
    expect(contractEntries([{ ...cl[0], monthly_amount: 0 }], [], "2026-12-18", null)).toEqual([]);
  });
});

import { expandEvents, layoutDay, type AgendaEvent } from "./agenda";
import { parseEntryLines, parseMoney } from "./import-entries";
const EV = (p: Partial<AgendaEvent>): AgendaEvent => ({ id: "e", user_id: "u", title: "T", description: null, location: null, color: "blue", visibility: "private", recurrence: "none", recur_until: null, start_date: "2026-11-18", end_date: null, start_time: null, end_time: null, ...p });
describe("agenda", () => {
  it("evento simples e multi-dia", () => {
    expect(expandEvents([EV({})], "2026-11-01", "2026-11-30")).toHaveLength(1);
    expect(expandEvents([EV({})], "2026-12-01", "2026-12-31")).toHaveLength(0);
    const multi = expandEvents([EV({ start_date: "2026-11-28", end_date: "2026-12-02" })], "2026-12-01", "2026-12-31");
    expect(multi).toHaveLength(1);
    expect(multi[0].endDate).toBe("2026-12-02");
  });
  it("repetições", () => {
    const w = expandEvents([EV({ recurrence: "weekly", start_date: "2026-11-02", start_time: "09:00" })], "2026-11-15", "2026-12-06");
    expect(w.map((o) => o.date)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"].filter((d) => d <= "2026-12-06"));
    const m = expandEvents([EV({ recurrence: "monthly", start_date: "2026-01-31" })], "2026-02-01", "2026-04-30");
    expect(m.map((o) => o.date)).toEqual(["2026-02-28", "2026-03-31", "2026-04-30"]);
    const u = expandEvents([EV({ recurrence: "daily", recur_until: "2026-11-20", start_date: "2026-11-18" })], "2026-11-01", "2026-11-30");
    expect(u).toHaveLength(3);
    expect(expandEvents([EV({ recurrence: "yearly", start_date: "2024-11-18" })], "2026-11-01", "2026-11-30")).toHaveLength(1);
  });
  it("colunas para eventos sobrepostos", () => {
    const occ = (id: string, s: string, e: string) => expandEvents([EV({ id, start_time: s, end_time: e })], "2026-11-18", "2026-11-18")[0];
    const l = layoutDay([occ("a", "09:00", "10:00"), occ("b", "09:30", "10:30"), occ("c", "11:00", "12:00")]);
    expect(l.find((x) => x.occ.event.id === "a")).toMatchObject({ col: 0, cols: 2 });
    expect(l.find((x) => x.occ.event.id === "b")).toMatchObject({ col: 1, cols: 2 });
    expect(l.find((x) => x.occ.event.id === "c")).toMatchObject({ col: 0, cols: 1 });
  });
});
describe("importação de planilha", () => {
  it("valores", () => {
    expect(parseMoney("R$ 1.234,56")).toBe(1234.56);
    expect(parseMoney("120,00")).toBe(120);
    expect(parsePrintMoney("")).toBeNull();
  });
  it("linhas da planilha de saídas", () => {
    const r = parseEntryLines("Chuteira     20/11/2026    Pendente\nVivo Empresarial\t17/11/2026\tR$ 72,50\tPendente\tFatura vencida em 25/10/2026\nKoin\t30/11/2026\tR$ 44,78\tPendente\t02/12\nsem data aqui\nPagaleve 27/11/2026 R$ 25,27 Pago Compra iFood 2/4");
    expect(r[0]).toMatchObject({ description: "Chuteira", due_date: "2026-11-20", amount: null, paid: false });
    expect(r[1]).toMatchObject({ description: "Vivo Empresarial", due_date: "2026-11-17", amount: 72.5, notes: "Fatura vencida em 25/10/2026" });
    expect(r[2]).toMatchObject({ description: "Koin", amount: 44.78, notes: "02/12" });
    expect(r[3].error).toBeTruthy();
    expect(r[4]).toMatchObject({ paid: true, notes: "Compra iFood 2/4" });
  });
});

describe("planilha de saídas (amostra real)", () => {
  it("lê todas as linhas e soma o total", () => {
    const txt = `Chuteira     20/11/2026    Pendente
Itaú\t13/11/2026\tR$ 120,00\tPendente\t
SAAE Casa anterior\t15/11/2026\tR$ 133,10\tPendente\t
Cartão de crédito\t17/11/2026\tR$ 280,38\tPendente\t
Vivo Pessoal\t17/11/2026\tR$ 42,90\tPendente\t
Vivo Empresarial\t17/11/2026\tR$ 72,50\tPendente\tFatura vencida em 25/10/2026
Empréstimo Leonardo\t17/11/2026\tR$ 700,00\tPendente\t
Koin\t30/11/2026\tR$ 44,78\tPendente\t02/12
Koin\t28/09/2027\tR$ 44,78\tPendente\t12/12`;
    const r = parseEntryLines(txt);
    expect(r).toHaveLength(9);
    expect(r.filter((x) => x.error)).toHaveLength(0);
    expect(r.filter((x) => x.amount == null).map((x) => x.description)).toEqual(["Chuteira"]);
    expect(Math.round(r.reduce((s, x) => s + (x.amount ?? 0), 0) * 100) / 100).toBe(1438.44);
    expect(r[8].due_date).toBe("2027-09-28");
  });
});

import { fmtColeta, spParts, spToISO } from "./dates";
describe("hora da coleta", () => {
  it("converte entre horário de São Paulo e instante ISO", () => {
    const iso = spToISO("2026-11-22", "18:30")!;
    expect(new Date(iso).toISOString()).toBe("2026-11-22T21:30:00.000Z");
    expect(spParts(iso)).toEqual({ date: "2026-11-22", time: "18:30" });
    expect(fmtColeta(iso)).toBe("22/11/2026 às 18:30");
    expect(spToISO("2026-11-22", "25:00")).toBeNull();
    expect(spToISO("", "10:00")).toBeNull();
  });
});

import { allowsMultiFormat, joinFormats, normalizeFormat, splitFormats } from "./format";
describe("formato múltiplo (Instagram)", () => {
  it("junta, separa e normaliza", () => {
    expect(joinFormats(["Feed (imagem)", "Stories"])).toBe("Feed (imagem) + Stories");
    expect(splitFormats("Feed (imagem) + Stories")).toEqual(["Feed (imagem)", "Stories"]);
    expect(splitFormats(null)).toEqual([]);
    expect(allowsMultiFormat(["Facebook", "Instagram"])).toBe(true);
    expect(allowsMultiFormat(["Facebook"])).toBe(false);
    expect(normalizeFormat("Feed (imagem) + Stories", true)).toBe("Feed (imagem) + Stories");
    expect(normalizeFormat("Feed (imagem) + Stories", false)).toBe("Feed (imagem)");
    expect(normalizeFormat("", true)).toBeNull();
  });
});

import { durationLabel } from "./tasks";
describe("duração do cartão", () => {
  it("formata", () => {
    expect(durationLabel("2026-11-18T17:00:00Z", "2026-11-18T18:15:00Z")).toBe("1h15");
    expect(durationLabel("2026-11-18T17:00:00Z", "2026-11-18T17:45:00Z")).toBe("45min");
    expect(durationLabel("2026-11-18T17:00:00Z", "2026-11-18T19:00:00Z")).toBe("2h");
    expect(durationLabel(null, "2026-11-18T19:00:00Z")).toBe("");
    expect(durationLabel("2026-11-18T19:00:00Z", "2026-11-18T17:00:00Z")).toBe("");
  });
});

import { advance, clampCfg, DEFAULT_CFG, fmtClock, startFocus } from "./pomodoro";
describe("pomodoro", () => {
  it("foco → pausa curta → pausa longa no 4º ciclo", () => {
    const t0 = 1_000_000;
    let p = startFocus("t", "Tarefa", DEFAULT_CFG, t0);
    expect(p.endsAt).toBe(t0 + 25 * 60000);
    let r = advance(p, DEFAULT_CFG, t0);
    expect(r).toMatchObject({ completedFocus: true, next: { phase: "short", done: 1 } });
    r = advance(r.next, DEFAULT_CFG, t0);
    expect(r).toMatchObject({ completedFocus: false, next: { phase: "ready", endsAt: null } });
    p = { ...p, done: 3 };
    expect(advance(p, DEFAULT_CFG, t0).next.phase).toBe("long");
  });
  it("relógio e limites", () => {
    expect(fmtClock(25 * 60000)).toBe("25:00");
    expect(fmtClock(61_000)).toBe("01:01");
    expect(fmtClock(-5)).toBe("00:00");
    expect(clampCfg({ focus: 0, short: 999, long: NaN, every: 1 })).toEqual({ focus: 1, short: 60, long: 15, every: 2 });
  });
});

import { deviationPct, elapsedMin, fmtMin, groupBy, stats } from "./time-report";
describe("relatório de tempo", () => {
  it("estatísticas", () => {
    expect(stats([])).toEqual({ n: 0, avg: null, median: null, total: 0 });
    expect(stats([10, 20, 60])).toEqual({ n: 3, avg: 30, median: 20, total: 90 });
    expect(stats([10, 20, 30, 40]).median).toBe(25);
  });
  it("tempo decorrido e formatação", () => {
    expect(elapsedMin("2026-11-18T17:00:00Z", "2026-11-18T18:15:00Z")).toBe(75);
    expect(elapsedMin("2026-11-18T18:00:00Z", "2026-11-18T17:00:00Z")).toBeNull();
    expect(elapsedMin("2026-11-01T00:00:00Z", "2026-11-18T00:00:00Z")).toBeNull();
    expect(elapsedMin(null, "2026-11-18T00:00:00Z")).toBeNull();
    expect(fmtMin(75)).toBe("1h15");
    expect(fmtMin(45)).toBe("45min");
    expect(fmtMin(120)).toBe("2h");
    expect(fmtMin(null)).toBe("—");
  });
  it("agrupa e compara com o estimado", () => {
    expect([...groupBy([1, 2, 3, 4], (n) => (n % 2 ? "i" : "p")).entries()]).toEqual([["i", [1, 3]], ["p", [2, 4]]]);
    expect(deviationPct(10, 12)).toBe(20);
    expect(deviationPct(0, 5)).toBeNull();
  });
});

import { compare, lastSunday, totals } from "./baseline";
describe("marco inicial (antes × depois)", () => {
  const N = (followers: number | null, reach: number | null, interactions: number | null) => ({ followers, views: null, reach, interactions, clicks: null });
  it("compara uma conta", () => {
    const l = compare(N(1000, 2000, 100), N(1300, 4000, 400));
    const f = l.find((x) => x.key === "followers")!;
    expect(f).toMatchObject({ before: 1000, after: 1300, delta: 300 });
    expect(f.deltaPct).toBeCloseTo(0.3);
    const e = l.find((x) => x.key === "engagement")!;
    expect(e.before).toBeCloseTo(0.05);
    expect(e.after).toBeCloseTo(0.1);
    expect(e.delta).toBeCloseTo(0.05);
    expect(l.find((x) => x.key === "clicks")!.delta).toBeNull();
  });
  it("totais usam só contas com dado nos dois lados", () => {
    const t = totals([{ before: N(1000, 2000, 100), after: N(1200, 3000, 300) }, { before: N(500, null, null), after: N(700, null, null) }, { before: N(null, null, null), after: N(900, null, null) }]);
    const f = t.find((x) => x.key === "followers")!;
    expect(f).toMatchObject({ before: 1500, after: 1900, delta: 400 });
    expect(t.find((x) => x.key === "reach")).toMatchObject({ before: 2000, after: 3000 });
    expect(t.find((x) => x.key === "engagement")!.before).toBeCloseTo(0.05);
  });
  it("último domingo", () => {
    expect(lastSunday("2026-11-18")).toBe("2026-11-15");
    expect(lastSunday("2026-11-15")).toBe("2026-11-15");
    expect(lastSunday("2026-11-16")).toBe("2026-11-15");
  });
});

import { defaultSteps, margin as printMargin, nextStatus, parseMoney as parsePrintMoney, stepProgress, isLateJob } from "./impressos";
describe("impressos", () => {
  it("fluxo e atraso", () => {
    expect(nextStatus("briefing")).toBe("criacao");
    expect(nextStatus("entregue")).toBeNull();
    expect(isLateJob("2026-01-01", "criacao", "2026-02-01")).toBe(true);
    expect(isLateJob("2026-01-01", "entregue", "2026-02-01")).toBe(false);
  });
  it("valores e etapas", () => {
    expect(parsePrintMoney("1.234,56")).toBe(1234.56);
    expect(parsePrintMoney("R$ 90")).toBe(90);
    expect(parsePrintMoney("")).toBeNull();
    expect(printMargin(500, 320)).toEqual({ value: 180, pct: 36 });
    expect(printMargin(null, 3)).toBeNull();
    expect(stepProgress([{ done: true }, { done: false }])).toEqual({ total: 2, done: 1, pct: 50 });
    expect(defaultSteps("revista").length).toBeGreaterThan(defaultSteps("zzz").length - 1);
  });
});

import { clientWeek, networkRows as netRows } from "./aggregate";
import { isMonthly } from "./constants";
describe("rede de dado mensal (Google)", () => {
  const G = "Google Meu Negócio";
  const ds = {
    clients: [{ id: "c", name: "C", is_internal: false, weekly_goal: 2, sort: 1 }],
    accounts: [{ id: "a1", client_id: "c", network: "Instagram" }, { id: "a2", client_id: "c", network: G }],
    posts: [], postNetworks: [], results: [],
    metrics: [
      { client_id: "c", network: G, week_start: "2026-10-05", followers: null, views: 100, reach: 50, interactions: 10, clicks: 5, learning: null },
      { client_id: "c", network: G, week_start: "2026-11-02", followers: null, views: 150, reach: 60, interactions: 12, clicks: 6, learning: null },
      { client_id: "c", network: "Instagram", week_start: "2026-11-02", followers: 10, views: 20, reach: 8, interactions: 2, clicks: 1, learning: null },
    ],
  } as unknown as Parameters<typeof clientWeek>[0];
  it("compara com o lançamento anterior e fica fora dos totais semanais", () => {
    expect(isMonthly(G)).toBe(true);
    const g = netRows(ds, "c", "2026-11-02").find((r) => r.network === G)!;
    expect(g.monthly).toBe(true);
    expect(g.viewsVar).toBeCloseTo(0.5);
    const w = clientWeek(ds, ds.clients[0], "2026-11-02");
    expect(w.views).toBe(20);
    expect(w.reach).toBe(8);
  });
});

import { addMonths, closableMonth, fmtMes, monthlyReport, monthStart } from "./monthly";
describe("fechamento mensal", () => {
  it("meses e dia de fechamento (dia 5)", () => {
    expect(monthStart("2026-11-19")).toBe("2026-11-01");
    expect(addMonths("2026-01-01", -1)).toBe("2025-12-01");
    expect(addMonths("2026-11-01", 2)).toBe("2027-01-01");
    expect(fmtMes("2026-10-01")).toBe("outubro de 2026");
    expect(closableMonth("2026-11-05")).toBe("2026-10-01");
    expect(closableMonth("2026-11-04")).toBe("2026-09-01");
    expect(closableMonth("2027-01-20")).toBe("2026-12-01");
  });
  it("compara o mês com o anterior e traz os campos do Google", () => {
    const c = { id: "c", name: "C" };
    const base = { followers: null, views: null, reach: null, interactions: null, clicks: null, learning: null };
    const rows = [
      { ...base, client_id: "c", network: "Instagram", month: "2026-09-01", followers: 10, reach: 100, interactions: 10 },
      { ...base, client_id: "c", network: "Instagram", month: "2026-10-01", followers: 15, reach: 200, interactions: 40 },
      { ...base, client_id: "c", network: "Google Meu Negócio", month: "2026-10-01", views: 112, interactions: 32, calls: 6, directions: 26 },
    ];
    const r = monthlyReport(c, ["Instagram", "Google Meu Negócio"], rows, [], "2026-10-01");
    expect(r.prev).toBe("2026-09-01");
    const ig = r.items[0];
    expect(ig.lines.find((l) => l.key === "followers")!.delta).toBe(5);
    expect(ig.lines.find((l) => l.key === "reach")!.label).toContain("(mês)");
    const g = r.items[1];
    expect(g.google.find((x) => x.key === "directions")!.cur).toBe(26);
    expect(g.has).toBe(true);
  });
});

describe("primeiro mês de medição", () => {
  it("mostra os números do mês mesmo sem mês anterior", () => {
    const base = { followers: null, views: null, reach: null, interactions: null, clicks: null, learning: null };
    const rows = [{ ...base, client_id: "c", network: "Instagram", month: "2026-10-01", followers: 5, views: 40, reach: 10, interactions: 3 }];
    const r = monthlyReport({ id: "c", name: "C" }, ["Instagram"], rows, [], "2026-10-01");
    expect(r.firstMonth).toBe(true);
    const f = r.lines.find((l) => l.key === "followers")!;
    expect(f.after).toBe(5);
    expect(f.delta).toBeNull();
  });
});

import { fmtPages, pagesSummary, sizeFrac } from "./impressos";
describe("páginas do trabalho (revista)", () => {
  it("soma ocupação, aprovadas e valor", () => {
    const pages = [
      { status: "aprovado", size: "1", value: 1500, kind: "anuncio" },
      { status: "produzindo", size: "1/2", value: 800, kind: "anuncio" },
      { status: "para_fazer", size: "1/4", value: null, kind: "materia" },
    ];
    const s = pagesSummary(pages, 24);
    expect(s).toMatchObject({ total: 3, approved: 1, pct: 33, used: 1.75, free: 22.25, value: 2300 });
    expect(sizeFrac("2")).toBe(2);
    expect(sizeFrac("3")).toBe(3);
    expect(pagesSummary([{ status: "para_fazer", size: "3", value: null, kind: "anuncio" }], 24).used).toBe(3);
    expect(fmtPages(14.5)).toBe("14,5");
    expect(pagesSummary([], null).free).toBeNull();
  });
});

import { datasDoMes, pascoa } from "./datas-importantes";
import { sanitize, parseResposta } from "./ai-suggest";
describe("datas importantes e sugestões da IA", () => {
  it("calcula Páscoa, Dia das Mães e Black Friday de 2026", () => {
    expect(pascoa(2026)).toBe("2026-04-05");
    expect(datasDoMes("2026-05-01").find((d) => d.nome === "Dia das Mães")?.date).toBe("2026-05-10");
    expect(datasDoMes("2026-11-01").find((d) => d.nome === "Black Friday")?.date).toBe("2026-11-27");
  });
  it("descarta datas fora do mês, formatos e redes inválidos e limita os posts", () => {
    const raw = {
      analise: ["ok", ""],
      tarefas: [{ titulo: "Pedir fotos", notas: "x", prazo: "2027-01-10" }, { titulo: "", notas: "", prazo: null }],
      posts: [
        { data: "2027-01-12", formato: "reels", tema: "Dica", redes: ["Instagram", "MySpace"], resumo: "Dica rápida", notas: "n" },
        { data: "2027-02-01", formato: "Reels", tema: "", redes: [], resumo: "fora do mês", notas: "" },
        { data: "2027-01-14", formato: "Podcast", tema: "", redes: ["Instagram"], resumo: "formato novo", notas: "" },
      ],
    };
    const s = sanitize(raw, { next: "2027-01-01", networks: ["Instagram"], weeklyGoal: 1 });
    expect(s.analise).toEqual(["ok"]);
    expect(s.tarefas).toHaveLength(1);
    expect(s.posts.map((p) => p.formato)).toEqual(["Reels", "Outro"]);
    expect(s.posts[0].redes).toEqual(["Instagram"]);
  });
});

describe("tarefa disfarçada de post", () => {
  it("move para tarefas o que não é conteúdo a publicar", () => {
    const raw = { analise: ["a"], tarefas: [], posts: [
      { data: "2027-01-08", formato: "", tema: "", redes: ["Instagram"], resumo: "Reunião rápida com o cliente", notas: "alinhar" },
      { data: "2027-01-09", formato: "Reels", tema: "Dica", redes: ["Instagram"], resumo: "Conferir o número de interações", notas: "" },
      { data: "2027-01-10", formato: "Reels", tema: "Dica", redes: ["Instagram"], resumo: "Macarrão na panela de queijo", notas: "" },
    ] };
    const s = sanitize(raw, { next: "2027-01-01", networks: ["Instagram"], weeklyGoal: 3 });
    expect(s.posts.map((p) => p.resumo)).toEqual(["Macarrão na panela de queijo"]);
    expect(s.tarefas.map((t) => t.titulo)).toEqual(["Reunião rápida com o cliente", "Conferir o número de interações"]);
  });
});

describe("resposta colada da IA", () => {
  const ctx = { next: "2027-01-01", networks: ["Instagram"], weeklyGoal: 3 };
  it("aceita JSON com cerca de código e texto em volta", () => {
    const txt = 'Claro! Aqui está:\n```json\n{"analise":["Subiu"],"tarefas":[],"posts":[{"data":"2027-01-12","formato":"Reels","tema":"Dica","redes":["Instagram"],"resumo":"Ideia","notas":"x"}]}\n```\nQualquer ajuste, avise.';
    const r = parseResposta(txt, ctx);
    expect(r.posts).toHaveLength(1);
    expect(r.analise).toEqual(["Subiu"]);
  });
  it("dá erro legível para texto sem JSON, JSON quebrado ou sem nada válido", () => {
    expect(() => parseResposta("sem json nenhum aqui", ctx)).toThrow(/Não encontrei/);
    expect(() => parseResposta('{"analise": ["a",', ctx)).toThrow(/Não encontrei|incompleto/);
    expect(() => parseResposta('{"analise":[],"tarefas":[],"posts":[]}', ctx)).toThrow(/não trouxe/);
  });
});

describe("mensagem pronta para o cliente", () => {
  it("junta a mensagem às notas da tarefa", () => {
    const r = sanitize({ analise: [], tarefas: [{ titulo: "Pedir fotos", notas: "Sem fotos os posts param.", mensagem_cliente: "Bom dia! Pode enviar as fotos?", prazo: "2027-01-05" }, { titulo: "Só equipe", notas: "ok", mensagem_cliente: "" }], posts: [] }, { next: "2027-01-01", networks: [], weeklyGoal: 2 });
    expect(r.tarefas[0].notas).toBe("Sem fotos os posts param.\n\nEnviar ao cliente: Bom dia! Pode enviar as fotos?");
    expect(r.tarefas[1].notas).toBe("ok");
  });
});

import { cleanUrl } from "./impressos";
describe("link do material", () => {
  it("normaliza e rejeita o que não é http/https", () => {
    expect(cleanUrl("drive.google.com/x")).toBe("https://drive.google.com/x");
    expect(cleanUrl(" https://a.com/b ")).toBe("https://a.com/b");
    expect(cleanUrl("javascript:alert(1)")).toBeNull();
    expect(cleanUrl("")).toBeNull();
  });
});

import { urgencyOf, byDue } from "./tasks";
import { addDays as addD } from "./dates";
import { digest, bucketOf, userModules } from "./alerts";
describe("urgência dos prazos", () => {
  const t = "2026-12-10";
  it("classifica por data", () => {
    expect(urgencyOf("2026-12-09", "a_fazer", t, addD)).toBe("late");
    expect(urgencyOf("2026-12-10", "a_fazer", t, addD)).toBe("late");
    expect(urgencyOf("2026-12-11", "a_fazer", t, addD)).toBe("soon");
    expect(urgencyOf("2026-12-12", "em_andamento", t, addD)).toBe("soon");
    expect(urgencyOf("2026-12-13", "a_fazer", t, addD)).toBe("ok");
    expect(urgencyOf(null, "a_fazer", t, addD)).toBeNull();
    expect(urgencyOf("2026-12-01", "concluido", t, addD)).toBeNull();
  });
  it("ordena por prazo, sem prazo por último", () => {
    const l = [{ due_date: null, position: 1 }, { due_date: "2026-12-12", position: 2 }, { due_date: "2026-12-11", position: 3 }].sort(byDue);
    expect(l.map((x) => x.due_date)).toEqual(["2026-12-11", "2026-12-12", null]);
  });
  it("monta o aviso de prazos de vários módulos", () => {
    const it = (module: "social" | "dev" | "financeiro", label: string, title: string, due: string) => ({ org: "o", module, label, title, due });
    const m = digest([it("social", "Tarefa", "A", "2026-12-08"), it("dev", "Marco", "B", "2026-12-10"), it("financeiro", "Pagar", "C", "2026-12-11"), it("social", "Tarefa", "longe", "2026-12-20")], "2026-12-10");
    expect(m?.title).toBe("Prazos: 1 atrasado, 1 vence hoje, 1 vence em até 2 dias");
    expect(m?.body).toContain("• Tarefa: A (08/12)");
    expect(m?.body).not.toContain("longe");
    expect(m?.url).toBe("/alertas");
    expect(digest([it("dev", "Marco", "B", "2026-12-10")], "2026-12-10")?.url).toBe("/alertas");
    expect(digest([], "2026-12-10")).toBeNull();
  });
  it("janela dos alertas ignora o muito antigo e o distante", () => {
    expect(bucketOf("2026-06-01", "2026-12-10")).toBeNull();
    expect(bucketOf("2026-09-01", "2026-12-10")).toBe("late");
    expect(bucketOf("2026-12-13", "2026-12-10")).toBeNull();
    expect(bucketOf("2026-12-12", "2026-12-10")).toBe("soon");
  });
  it("financeiro só para dono/administrador", () => {
    expect(userModules("colaborador", null, ["social", "financeiro"])).toEqual(["social"]);
    expect(userModules("admin", null, ["social", "financeiro"])).toEqual(["social", "financeiro"]);
  });
});

import { metaWindow } from "./meta-collect";
describe("janela da Meta", () => {
  it("semana: 7 dias, de segunda a domingo (São Paulo)", () => {
    const w = metaWindow("week", "2026-11-16");
    expect(w.days).toBe(7);
    expect(w.end).toBe("2026-11-22");
    expect(w.until - w.since).toBe(7 * 86400);
    expect(new Date(w.since * 1000).toISOString()).toBe("2026-11-16T03:00:00.000Z");
  });
  it("mês: do dia 1 ao último dia", () => {
    expect(metaWindow("month", "2026-11-01").days).toBe(30);
    expect(metaWindow("month", "2026-12-01").days).toBe(31);
    expect(metaWindow("month", "2026-02-01").end).toBe("2026-02-28");
  });
});

import { mapGmn, sumSeries } from "./gmn";
describe("Google Meu Negócio", () => {
  it("soma as séries diárias (dias zerados são omitidos) e mapeia para os campos do fechamento", () => {
    const body = { multiDailyMetricTimeSeries: [{ dailyMetricTimeSeries: [
      { dailyMetric: "BUSINESS_IMPRESSIONS_MOBILE_MAPS", timeSeries: { datedValues: [{ value: "10" }, { value: "5" }, {}] } },
      { dailyMetric: "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", timeSeries: { datedValues: [{ value: "20" }] } },
      { dailyMetric: "CALL_CLICKS", timeSeries: { datedValues: [{ value: "3" }, { value: "1" }] } },
      { dailyMetric: "WEBSITE_CLICKS" },
    ] }] };
    const sums = sumSeries(body);
    expect(sums.CALL_CLICKS).toBe(4);
    expect(sums.WEBSITE_CLICKS).toBe(0);
    const v = mapGmn(sums);
    expect(v).toEqual({ views: 35, interactions: 4, calls: 4, directions: 0, website_clicks: 0, chat_clicks: 0, bookings: 0 });
    expect(mapGmn(sumSeries({}))).toMatchObject({ views: 0, interactions: 0 });
  });
});

import { insightsOf, parseReport, variation, type GaData } from "./ga-data";
describe("Google Analytics (GA4)", () => {
  it("converte o relatório da API em linhas numéricas", () => {
    const rows = parseReport({ rows: [{ dimensionValues: [{ value: "mobile" }], metricValues: [{ value: "120" }, { value: "0.61" }] }, { dimensionValues: [{ value: "desktop" }] }] });
    expect(rows).toEqual([{ d: ["mobile"], m: [120, 0.61] }, { d: ["desktop"], m: [] }]);
    expect(parseReport(undefined)).toEqual([]);
  });
  it("calcula variação e leituras (horário de pico, dia forte, celular, origem)", () => {
    expect(variation(110, 100)).toBe(10);
    expect(variation(5, 0)).toBeNull();
    expect(variation(5, undefined)).toBeNull();
    const t = { activeUsers: 80, newUsers: 50, sessions: 100, engagedSessions: 60, engagementRate: 0.6, screenPageViews: 200, averageSessionDuration: 70, bounceRate: 0.75, eventCount: 500 };
    const d: GaData = { period: { start: "2026-12-07", end: "2026-12-13" }, prevPeriod: { start: "2026-11-30", end: "2026-12-06" }, totals: t, prev: null, keyEvents: null,
      daily: [{ date: "20261207", sessions: 10, users: 8, views: 20 }, { date: "20261208", sessions: 60, users: 50, views: 100 }],
      hourly: [{ hour: 20, sessions: 40, users: 30 }, { hour: 9, sessions: 10, users: 9 }],
      devices: [{ name: "mobile", sessions: 70, users: 50 }], channels: [{ name: "Organic Search", sessions: 55, users: 40 }], sources: [], landing: [{ name: "/", sessions: 50, users: 40, engagementRate: 0.5 }], countries: [], cities: [], os: [], browsers: [], userType: [], pages: [], events: [] };
    const ins = insightsOf(d).join(" | ");
    expect(ins).toContain("Horário de pico: 20h");
    expect(ins).toContain("terça");
    expect(ins).toContain("Celular: 70%");
    expect(ins).toContain("Organic Search");
    expect(ins).toContain("rejeição alta");
    expect(insightsOf({ ...d, totals: { ...t, sessions: 0 } })).toEqual(["Sem visitas no período."]);
    const bots = insightsOf({ ...d, countries: [{ name: "United States", sessions: 90, users: 80 }, { name: "Brazil", sessions: 10, users: 8 }], cities: [{ name: "Boardman", sessions: 80, users: 70 }], channels: [{ name: "Direct", sessions: 98, users: 80 }], totals: { ...t, engagementRate: 0.06 } }).join(" | ");
    expect(bots).toContain("Visitas do Brasil: 10 de 100 (10%)");
    expect(bots).toContain("robôs");
  });
});

import { resultWeekParam } from "./params";
describe("semana padrão das telas de resultado", () => {
  const at = (iso: string) => new Date(`${iso}T15:00:00Z`);
  it("segunda e terça abrem a semana que fechou; quarta em diante a atual", () => {
    expect(resultWeekParam({}, "semana", at("2026-12-14"))).toBe("2026-12-07"); // segunda
    expect(resultWeekParam({}, "semana", at("2026-12-15"))).toBe("2026-12-07"); // terça
    expect(resultWeekParam({}, "semana", at("2026-12-16"))).toBe("2026-12-14"); // quarta
    expect(resultWeekParam({}, "semana", at("2026-12-20"))).toBe("2026-12-14"); // domingo
  });
  it("?semana= explícito sempre vale", () => {
    expect(resultWeekParam({ semana: "2026-12-16" }, "semana", at("2026-12-14"))).toBe("2026-12-14");
  });
});

import { audienceRows } from "./aggregate";
import { sampleDataset } from "./fixtures/sample";
describe("quem viu: seguidores x não seguidores", () => {
  it("pondera pelas visualizações e só considera Instagram/Facebook", () => {
    const ds = sampleDataset(2);
    const posts = ds.posts.filter((p) => p.client_id === "c1");
    const week = "2026-11-16";
    const inWeek = posts.filter((p) => p.post_date >= week && p.post_date <= "2026-11-22");
    expect(inWeek.length).toBeGreaterThan(1);
    ds.results = ds.results.map((r) => ({ ...r, followers_pct: null }));
    const [a, b] = inWeek;
    const set = (id: string, net: string, views: number, pct: number) => {
      const r = ds.results.find((x) => x.post_id === id && x.network === net);
      if (r) { r.views = views; r.followers_pct = pct; }
    };
    set(a.id, "Facebook", 1000, 80);
    set(b.id, "Facebook", 3000, 40);
    const rows = audienceRows(ds, "c1", week);
    const fb = rows.find((r) => r.network === "Facebook");
    expect(fb?.followersPct).toBe(50); // (80*1000 + 40*3000) / 4000
    expect(rows.every((r) => r.network === "Instagram" || r.network === "Facebook")).toBe(true);
  });
});

import { pctField } from "./form";
import { fmtAudPct, nonFollowers } from "./audience";
describe("porcentagem com decimal", () => {
  it("aceita vírgula/ponto, limita a 0-100 e formata em pt-BR", () => {
    expect(pctField("86,7")).toBe(86.7);
    expect(pctField("86.7%")).toBe(86.7);
    expect(pctField("100")).toBe(100);
    expect(pctField("140")).toBe(100);
    expect(pctField("")).toBeNull();
    expect(pctField("abc")).toBeNull();
    expect(fmtAudPct(86.7)).toBe("86,7%");
    expect(fmtAudPct(87)).toBe("87%");
    expect(nonFollowers(86.7)).toBe(13.3);
  });
});

import { classify, listNameFromFile, parseCsv, parseProspects, phoneKind, whatsappLink } from "./prospeccao";
const CSV = [
  "Nome da empresa;Endereço completo;Bairro;Nota no Google;Número de avaliações;Telefone;WhatsApp;Instagram;Site oficial;Tipo de negócio;Público-alvo aparente;Pontos fortes;Pontos fracos;Presença digital;Responde avaliações no Google",
  'Eletricista 24H José Adriano;"São Lourenço - MG, 37470-000 (Plus Code VWMX+XP; sem rua)";Não informado;5,0;30;(35) 99958-5260;Não confirmado (nº de celular);https://www.instagram.com/eletricista_joseadriano;Não (o link de site aponta para o Instagram);Eletricista autônomo;Residências;Preço justo;Nenhuma reclamação;Médio;Não',
  "Casal eletricista;R. José Simeão Dutra, 1506;Nossa Senhora de Lourdes;5,0;10;(35) 98885-7792;Não confirmado;Não;Não;Eletricistas;Residências;Qualidade;Nenhuma;Fraco;Sim",
  "Auto Elétrica Elson;R. Ministro, 96;Madureira;4,3;18;(35) 3331-2535;Não (fixo);Não;Não;Autoelétrica;Donos;Educado;3 notas baixas;Fraco;Não",
  'Élcio F Maciel;R. Mal. Floriano, 173;Não informado;1,0;1;"(35) 3331-2535 (mesmo número da Auto Elétrica Elson; provavelmente errado)";Não (fixo);Não;Não;Eletricista;Residências;—;Única avaliação diz que o número não é do Élcio (cadastro desatualizado);Fraco;Não',
  "Tec Ar;Av. Damião, 787;Não informado;4,7;58;(35) 3332-6008;Não (fixo);Não (tem Facebook: https://www.facebook.com/1.refrigeracaotecar);Não (o link de site aponta para o Facebook);Oficina;Motoristas;Atendimento;Reclamações;Médio;Sim",
  "JF Engenharia;R. Barão;Não informado;Sem avaliações;0;(35) 99223-4240;Não confirmado;Não;https://jf-engenharia.vercel.app/;Engenharia;Obras;Site próprio;Sem avaliações;Fraco;Sem avaliações para responder",
].join("\n");
describe("prospecção (CSV e cores)", () => {
  const r = parseProspects(CSV);
  const by = (n: string) => r.rows.find((x) => x.name.startsWith(n))!;
  it("lê ; com aspas e normaliza os campos", () => {
    expect(r.error).toBeUndefined();
    expect(r.rows).toHaveLength(6);
    expect(by("Eletricista 24H").address).toContain("Plus Code VWMX+XP; sem rua"); // ; dentro de aspas
    expect(by("Eletricista 24H")).toMatchObject({ phone: "(35) 99958-5260", rating: 5, reviews: 30, presence: "medio", responds_reviews: "nao", instagram: "https://www.instagram.com/eletricista_joseadriano", website: null });
    expect(by("Tec Ar").facebook).toBe("https://www.facebook.com/1.refrigeracaotecar");
    expect(by("JF").website).toBe("https://jf-engenharia.vercel.app/");
    expect(by("JF")).toMatchObject({ rating: null, responds_reviews: "sem" });
    expect(by("Élcio").phone).toBe("(35) 3331-2535");
    expect(parseCsv("a,b\n1,2").length).toBe(2);
  });
  it("classifica em verde/amarelo/vermelho", () => {
    expect(classify(by("Casal")).color).toBe("verde");            // celular + fraca + sem IG/site
    expect(classify(by("JF")).color).toBe("verde");
    expect(classify(by("Eletricista 24H")).color).toBe("amarelo"); // tem Instagram, presença média
    expect(classify(by("Auto Elétrica Elson")).color).toBe("amarelo"); // fixo nunca chega a verde
    expect(classify(by("Élcio")).color).toBe("vermelho");          // cadastro errado
    expect(classify({ ...by("Casal"), phone: null }).color).toBe("vermelho");
  });
  it("links de contato e nome da lista", () => {
    expect(phoneKind("(35) 99958-5260")).toBe("celular");
    expect(phoneKind("(35) 3331-2535")).toBe("fixo");
    expect(whatsappLink("(35) 99958-5260")).toBe("https://wa.me/5535999585260");
    expect(whatsappLink("(35) 3331-2535")).toBeNull();
    expect(listNameFromFile("prospeccao_eletricistas_sao_lourenco.csv")).toBe("Eletricistas Sao Lourenco");
  });
  it("erro claro sem a coluna do nome", () => {
    expect(parseProspects("x;y\n1;2").error).toMatch(/nome da empresa/i);
  });
});
