import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { addDays, diaSemana, fmtData, fmtPeriodo, isValidISO, todayISO, weekEnd, weekStart } from "@/lib/dates";
import { one } from "@/lib/params";
import { socialClientFilter } from "@/lib/social-clients";
import DateInput from "@/components/DateInput";
import EngagementCard from "@/components/EngagementCard";
import { addProfile, markProfileCommented, removeProfile } from "./actions";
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
  const profRes = await sb.from("engagement_profiles").select("id,client_id,handle,note,last_commented_on").order("last_commented_on", { ascending: true, nullsFirst: true });
  const profiles = (profRes.data ?? []) as { id: string; client_id: string; handle: string; note: string | null; last_commented_on: string | null }[];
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

          <section className="card space-y-3">
            <h2 className="text-base font-bold text-navy">Perfis para comentar</h2>
            <p className="text-sm text-slate-600">Até 10 por cliente, com post recente. Os que estão há mais tempo sem comentário aparecem primeiro; use “Comentei” para registrar.</p>
            {profRes.error && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
                Para usar a lista, rode a migração <code>supabase/migrations/20261221000002_engajamento_perfis.sql</code> no Supabase.
              </div>
            )}
            {list.map((c) => {
              const mine = profiles.filter((p) => p.client_id === c.id);
              return (
                <details key={c.id} className="rounded-lg border border-line px-3 py-2" open={mine.length > 0 && mine.length < 4}>
                  <summary className="cursor-pointer text-sm font-semibold text-navy">{c.name} <span className="font-normal text-slate-500">({mine.length} perfis)</span></summary>
                  <ul className="mt-2 divide-y divide-line text-sm">
                    {mine.map((p) => {
                      const gap = p.last_commented_on ? Math.round((Date.parse(today) - Date.parse(p.last_commented_on)) / 86400000) : null;
                      return (
                        <li key={p.id} className="flex flex-wrap items-center gap-2 py-1.5">
                          <a href={`https://www.instagram.com/${p.handle}/`} target="_blank" rel="noreferrer" className="font-medium text-navy underline">@{p.handle}</a>
                          {p.note && <span className="text-slate-500">{p.note}</span>}
                          <span className={`ml-auto text-xs ${gap === null || gap >= 7 ? "text-amber-700" : "text-slate-500"}`}>
                            {gap === null ? "nunca comentou" : gap === 0 ? "comentou hoje" : `há ${gap} dia(s)`}
                          </span>
                          <form action={markProfileCommented}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="day" value={today} /><button className="btn btn-ghost !px-2 !py-1 text-xs">Comentei</button></form>
                          <form action={removeProfile}><input type="hidden" name="id" value={p.id} /><button className="btn btn-ghost !px-2 !py-1 text-xs" aria-label={`Remover @${p.handle}`}>Remover</button></form>
                        </li>
                      );
                    })}
                    {mine.length === 0 && <li className="py-1.5 text-slate-500">Nenhum perfil ainda.</li>}
                  </ul>
                  <form action={addProfile} className="mt-2 flex flex-wrap gap-2">
                    <input type="hidden" name="client_id" value={c.id} />
                    <input name="handle" required placeholder="@perfil ou link do Instagram" className="input !w-56" />
                    <input name="note" placeholder="Tipo (ex.: turismo local)" className="input !w-48" />
                    <button className="btn">Adicionar</button>
                  </form>
                </details>
              );
            })}
          </section>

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
