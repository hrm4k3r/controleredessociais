import { createClient } from "@/lib/supabase/server";
import { addDays } from "@/lib/dates";
import { one, weekParam } from "@/lib/params";
import { WeekBar } from "@/components/ui";
import { socialClientFilter } from "@/lib/social-clients";
import Kanban from "@/components/Kanban";
import { loadMemberNames } from "@/lib/members";
import { loadLists } from "@/lib/data";
import type { Task } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export default async function Tarefas({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const week = weekParam(sp);
  const clientFilter = one(sp.cliente) ?? "";
  const sb = await createClient();
  const onlySocial = await socialClientFilter(sb);
  const [{ data: clients }, tasksRes] = await Promise.all([
    onlySocial(sb.from("clients").select("id,name").eq("active", true)).order("sort"),
    (async () => {
      const base = "id,client_id,title,notes,status,due_date,week_start,position,post_id,created_by,completed_by,created_at,format,theme,networks";
      const run = (cols: string) => { let q = sb.from("tasks").select(cols).eq("week_start", week).order("position"); if (clientFilter) q = q.eq("client_id", clientFilter); return q; };
      // Início/fim: se a migração 13 ainda não rodou, carrega sem eles.
      const all = await run(`${base},started_at,finished_at,pomodoros,focus_minutes,client_reply`);
      if (!all.error) return all;
      const full = await run(`${base},started_at,finished_at,pomodoros,focus_minutes`);
      if (!full.error) return full;
      const withTimes = await run(`${base},started_at,finished_at`);
      return withTimes.error ? run(base) : withTimes;
    })(),
  ]);
  const names = await loadMemberNames(sb);
  const lists = await loadLists(sb);
  const { data: accs } = await sb.from("accounts").select("client_id,network");
  const accountsByClient: Record<string, string[]> = {};
  for (const a of accs ?? []) (accountsByClient[a.client_id as string] ??= []).push(a.network as string);
  const nextWeek = new URLSearchParams({ semana: addDays(week, 7), ...(clientFilter ? { cliente: clientFilter } : {}) });

  return (
    <div className="space-y-5">
      <h1 className="page-title">Tarefas</h1>
      <p className="-mt-3 text-sm text-slate-600">Quadro semanal das postagens a criar.</p>
      <div className="flex flex-wrap items-center gap-3">
        <WeekBar path="/tarefas" week={week} extra={{ cliente: clientFilter }} />
        <form method="get" className="flex items-center gap-2">
          <input type="hidden" name="semana" value={week} />
          <select name="cliente" defaultValue={clientFilter} className="input !w-auto">
            <option value="">Todos os clientes</option>
            {(clients ?? []).map((c) => <option key={c.id as string} value={c.id as string}>{c.name as string}</option>)}
          </select>
          <button className="btn btn-ghost">Filtrar</button>
        </form>
      </div>
      {tasksRes.error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
          Não foi possível carregar as tarefas. Se for a primeira vez, rode a migração <code>supabase/migrations/20261118000002_tarefas.sql</code> no Supabase.
        </div>
      ) : (
        <Kanban
          key={`${week}|${clientFilter}`} week={week} names={names} formats={lists.formats} themes={lists.themes} accountsByClient={accountsByClient} initial={(tasksRes.data ?? []) as unknown as Task[]}
          clients={(clients ?? []).map((c) => ({ id: c.id as string, name: c.name as string }))}
          nextWeekHref={`/tarefas?${nextWeek.toString()}`} defaultClientId={clientFilter || undefined}
        />
      )}
    </div>
  );
}
