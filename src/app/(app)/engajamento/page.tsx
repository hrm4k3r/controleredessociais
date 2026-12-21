import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { addDays, diaSemana, fmtData, fmtPeriodo, isValidISO, todayISO, weekEnd, weekStart } from "@/lib/dates";
import { one } from "@/lib/params";
import { socialClientFilter } from "@/lib/social-clients";
import DateInput from "@/components/DateInput";
import EngagementCard from "@/components/EngagementCard";
import { dayDone, TARGETS, weekSummary, type EngRow } from "@/lib/engagement";

export const dynamic = "force-dynamic";

export default async function Engajamento({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const today = todayISO();
  const diaRaw = one(sp.dia);
  const day = isValidISO(diaRaw) ? diaRaw : today;
  const week = weekStart(day);
  const sb = await createClient();
  const onlySocial = await socialClientFilter(sb);
  const [{ data: clients }, logRes] = await Promise.all([
    onlySocial(sb.from("clients").select("id,name").eq("active", true)).order("sort"),
    sb.from("engagement_log").select("client_id,day,comments,groups,replies,dms,notes").gte("day", week).lte("day", weekEnd(week)),
  ]);
  const list = (clients ?? []).map((c) => ({ id: c.id as string, name: c.name as string }));
  const rows = (logRes.data ?? []) as EngRow[];
  const href = (d: string) => `/engajamento?dia=${d}`;
  const dayRows = new Map(rows.filter((r) => r.day === day).map((r) => [r.client_id, r]));
  const goal = TARGETS.comments ?? 0;
  const doneToday = list.filter((c) => dayDone(dayRows.get(c.id))).length;

  return (
    <div className="space-y-5">
      <h1 className="page-title">Engajamento diário</h1>
      <p className="-mt-3 text-sm text-slate-600">Rotina manual de comentários, grupos e respostas, por cliente. Meta de {goal} comentários por dia em cada conta; os demais contadores são só acompanhamento.</p>

      <div className="flex flex-wrap items-center gap-2">
        <Link href={href(addDays(day, -1))} className="btn btn-ghost" aria-label="Dia anterior">←</Link>
        <div className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-navy">{diaSemana(day)} {fmtData(day)}{day === today ? " (hoje)" : ""}</div>
        <Link href={href(addDays(day, 1))} className="btn btn-ghost" aria-label="Próximo dia">→</Link>
        <Link href={href(today)} className={`btn ${day === today ? "" : "btn-ghost"}`}>Hoje</Link>
        <form method="get" className="flex items-center gap-2">
          <DateInput name="dia" defaultValue={day} className="input !w-36" ariaLabel="Ir para o dia" />
          <button className="btn btn-ghost">Ir</button>
        </form>
      </div>

      <details className="card text-sm">
        <summary className="cursor-pointer font-semibold text-navy">Como fazer (e o que evitar)</summary>
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          <ul className="list-disc space-y-1 pl-5">
            <li>Comentário de 1 ou 2 frases que acrescenta algo (opinião ou pergunta), não só elogio.</li>
            <li>Comentar logo nos primeiros minutos de posts de contas maiores do nicho e de contas locais.</li>
            <li>Responder todos os comentários dos nossos posts na primeira hora e as mensagens diretas.</li>
            <li>Grupos do Facebook: só os que permitem divulgação; enviar o vídeo ou a imagem direto e participar do grupo.</li>
          </ul>
          <ul className="list-disc space-y-1 pl-5">
            <li>Evitar: comentário genérico (“lindo!”), só emoji, link no comentário, curtir em massa, automação e grupos de curtidas.</li>
            <li>Constância vale mais que maratona: de 15 a 20 minutos por dia no total.</li>
            <li>Resultado aparece em 3 a 6 semanas. Compare duas semanas seguidas, olhando uma métrica por cliente.</li>
          </ul>
        </div>
      </details>

      {logRes.error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
          Não foi possível carregar a rotina. Se for a primeira vez, rode a migração <code>supabase/migrations/20261221000001_engajamento.sql</code> no Supabase.
        </div>
      ) : (
        <>
          <p className="text-sm font-semibold text-navy">{doneToday} de {list.length} contas com a meta do dia cumprida</p>
          <div className="space-y-4">
            {list.map((c) => {
              const r = dayRows.get(c.id);
              return (
                <EngagementCard
                  key={`${c.id}|${day}`} clientId={c.id} name={c.name} day={day}
                  initial={{ comments: r?.comments ?? 0, groups: r?.groups ?? 0, replies: r?.replies ?? 0, dms: r?.dms ?? 0, notes: r?.notes ?? "" }}
                />
              );
            })}
            {list.length === 0 && <p className="text-sm text-slate-500">Nenhum cliente ativo.</p>}
          </div>

          <section className="card space-y-2">
            <h2 className="text-base font-bold text-navy">Semana {fmtPeriodo(week)}</h2>
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr>{["Cliente", "Coment.", "Grupos", "Respostas", "Msgs", "Dias com meta"].map((h) => <th key={h} className="th">{h}</th>)}</tr>
              </thead>
              <tbody>
                {list.map((c) => {
                  const s = weekSummary(rows, c.id);
                  return (
                    <tr key={c.id}>
                      <td className="td font-medium">{c.name}</td>
                      <td className="td num">{s.comments}</td>
                      <td className="td num">{s.groups}</td>
                      <td className="td num">{s.replies}</td>
                      <td className="td num">{s.dms}</td>
                      <td className="td num">{s.daysDone} de 7</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
