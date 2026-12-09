import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAccess } from "@/lib/access";
import { moduleById, type ModuleId } from "@/lib/modules";
import { addDays, diaSemana, fmtDiaMes, todayISO } from "@/lib/dates";
import { AHEAD_DAYS, LOOKBACK_DAYS, bucketOf, loadAlertItems, type AlertItem, type Bucket } from "@/lib/alerts";
import { one } from "@/lib/params";

export const dynamic = "force-dynamic";

/** Para onde cada tipo de item leva ao clicar. */
const HREF: Record<string, string> = {
  Tarefa: "/tarefas", Post: "/postagens", Item: "/dev", Marco: "/dev", Projeto: "/dev/projetos",
  Pagar: "/caixa/lancamentos", Receber: "/caixa/lancamentos", Compromisso: "/agenda", Entrega: "/impressos/trabalhos", Etapa: "/impressos/trabalhos", Página: "/impressos/trabalhos",
};
const SECTIONS: { id: Bucket; title: string; tone: string }[] = [
  { id: "late", title: "Atrasados", tone: "border-red-500/60 bg-red-500/10 text-red-600" },
  { id: "today", title: "Vencem hoje", tone: "border-amber-500/60 bg-amber-500/10 text-amber-600" },
  { id: "soon", title: `Próximos ${AHEAD_DAYS} dias`, tone: "border-emerald-500/60 bg-emerald-500/10 text-emerald-600" },
];
const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Todos os prazos de todas as gestões: o que já passou, o que vence hoje e o que vem nos próximos dias. */
export default async function Alertas({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const sb = await createClient();
  const access = await getAccess(sb);
  if (!access) redirect("/login");
  const today = todayISO();
  const mods = access.modules;
  const filtro = one(sp.modulo) ?? "";
  const all = (await loadAlertItems(sb, today)).filter((i) => i.org === access.orgId && mods.includes(i.module) && (!i.userId || i.userId === access.userId));
  const rows = all.map((i) => ({ i, b: bucketOf(i.due, today) })).filter((r): r is { i: AlertItem; b: Bucket } => r.b !== null);
  const shown = rows.filter((r) => !filtro || r.i.module === filtro);
  const count = (m?: ModuleId) => rows.filter((r) => !m || r.i.module === m).length;
  const modName = (m: ModuleId) => moduleById(m).name;

  return (
    <div className="space-y-6">
      <h1 className="page-title">Alertas de prazo</h1>
      <p className="-mt-3 text-sm text-slate-600">Tudo o que tem data nas suas gestões e ainda está em aberto: atrasados (desde {fmtDiaMes(addDays(today, -LOOKBACK_DAYS))}, {LOOKBACK_DAYS} dias atrás), os que vencem hoje e os dos próximos {AHEAD_DAYS} dias.</p>

      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/alertas" className={`rounded-lg border px-3 py-1.5 ${!filtro ? "border-accent bg-accent/10 font-semibold" : "border-line"}`}>Todas ({count()})</Link>
        {mods.map((m) => <Link key={m} href={`/alertas?modulo=${m}`} className={`rounded-lg border px-3 py-1.5 ${filtro === m ? "border-accent bg-accent/10 font-semibold" : "border-line"}`}>{modName(m)} ({count(m)})</Link>)}
      </div>

      {shown.length === 0 && <div className="card text-sm text-slate-600">Nada pendente nesta janela. 🎉</div>}

      {SECTIONS.map((s) => {
        const list = shown.filter((r) => r.b === s.id).sort((a, b) => a.i.due.localeCompare(b.i.due) || a.i.module.localeCompare(b.i.module));
        if (!list.length) return null;
        return (
          <section key={s.id} className="card space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><span className={`rounded-full border px-2 py-0.5 text-xs ${s.tone}`}>{list.length}</span>{s.title}</h2>
            <ul className="divide-y divide-line">
              {list.map((r, k) => {
                const d = dias(r.i.due, today);
                return (
                  <li key={`${r.i.label}|${r.i.title}|${r.i.due}|${k}`}>
                    <Link href={HREF[r.i.label] ?? "/modulos"} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm hover:bg-accent/5">
                      <span className="w-28 shrink-0 text-slate-600">{diaSemana(r.i.due)}, {fmtDiaMes(r.i.due)}</span>
                      <span className="w-24 shrink-0 rounded-md border border-line px-2 py-0.5 text-center text-xs">{r.i.label}</span>
                      <span className="min-w-0 flex-1 break-words">{r.i.title}</span>
                      <span className="shrink-0 text-xs text-slate-500">{modName(r.i.module)}{s.id === "late" ? ` · ${d} dia${d > 1 ? "s" : ""} de atraso` : ""}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
