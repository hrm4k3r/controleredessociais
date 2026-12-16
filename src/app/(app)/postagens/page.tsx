import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadDataset, loadLists } from "@/lib/data";
import { addDays, diaSemana, fmtData, fmtDiaMes, isValidISO, todayISO, weekEnd, weekStart } from "@/lib/dates";
import { STATUSES } from "@/lib/constants";
import DateInput from "@/components/DateInput";
import { one, ok as okParam, weekParam } from "@/lib/params";
import { Flash, WeekBar } from "@/components/ui";
import PostForm from "@/components/PostForm";
import StatusSelect from "@/components/StatusSelect";
import Author from "@/components/Author";
import { loadMemberNames } from "@/lib/members";
import { savePost } from "./actions";

export default async function Postagens({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const diaRaw = one(sp.dia);
  const dia = isValidISO(diaRaw) ? diaRaw : "";
  const week = dia ? weekStart(dia) : weekParam(sp);
  const clientFilter = one(sp.cliente) ?? "";
  const situacaoRaw = one(sp.situacao) ?? "";
  const situacao = (STATUSES as readonly string[]).includes(situacaoRaw) ? situacaoRaw : "";
  const atrasados = one(sp.atrasados) === "1";
  const url = (o: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(o)) if (v) q.set(k, v);
    return `/postagens?${q.toString()}`;
  };
  const base = { cliente: clientFilter, situacao };
  const back = url({ ...base, semana: week, dia, atrasados: atrasados ? "1" : "" });
  const sb = await createClient();
  const [ds, lists] = await Promise.all([loadDataset(sb), loadLists(sb)]);
  const nameOf = new Map(ds.clients.map((c) => [c.id, c.name]));
  const accountsByClient: Record<string, string[]> = {};
  for (const a of ds.accounts) (accountsByClient[a.client_id] ??= []).push(a.network);
  const end = weekEnd(week);
  const inScope = (p: { client_id: string }) => !clientFilter || p.client_id === clientFilter;
  // Atrasado: ainda Planejado ou Agendado, com data anterior a hoje.
  const lateAll = ds.posts.filter((p) => inScope(p) && p.post_date < today && (p.status === "Planejado" || p.status === "Agendado"));
  const posts = (atrasados ? lateAll : ds.posts.filter((p) => inScope(p) && p.post_date >= (dia || week) && p.post_date <= (dia || end)))
    .filter((p) => !situacao || p.status === situacao)
    .sort((a, b) => a.post_date.localeCompare(b.post_date));
  const label = atrasados ? "Atrasados" : dia ? (dia === today ? "Hoje" : dia === tomorrow ? "Amanhã" : fmtData(dia)) : "Semana";
  const byStatus = STATUSES.map((st) => [st, posts.filter((p) => p.status === st).length] as const).filter(([, n]) => n > 0);
  const netsOf = (id: string) => ds.postNetworks.filter((n) => n.post_id === id).map((n) => n.network);
  // Autoria: consulta separada e tolerante (funciona mesmo antes da migração de autoria).
  const { data: authorRows } = posts.length ? await sb.from("posts").select("id,created_by,updated_by").in("id", posts.map((p) => p.id)) : { data: [] };
  const authors = new Map((authorRows ?? []).map((r) => [r.id as string, r as { created_by: string | null; updated_by: string | null }]));
  const names = await loadMemberNames(sb);

  return (
    <div className="space-y-5">
      <h1 className="page-title">Postagens</h1>
      <Flash ok={okParam(sp)} />
      <details className="card" open={posts.length === 0}>
        <summary className="cursor-pointer font-semibold text-navy">+ Novo post</summary>
        <div className="mt-4">
          <PostForm action={savePost} clients={ds.clients} accountsByClient={accountsByClient} formats={lists.formats} themes={lists.themes} today={today >= week && today <= end ? today : week} defaultClientId={clientFilter || undefined} back={back} />
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-3">
        <WeekBar path="/postagens" week={week} extra={{ cliente: clientFilter, situacao }} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link href={url({ ...base, semana: weekStart(today), dia: today })} className={`btn ${dia === today && !atrasados ? "" : "btn-ghost"}`}>Hoje</Link>
        <Link href={url({ ...base, semana: weekStart(tomorrow), dia: tomorrow })} className={`btn ${dia === tomorrow && !atrasados ? "" : "btn-ghost"}`}>Amanhã</Link>
        <Link href={url({ ...base, semana: week })} className={`btn ${!dia && !atrasados ? "" : "btn-ghost"}`}>Semana toda</Link>
        <form method="get" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="semana" value={week} />
          {atrasados && <input type="hidden" name="atrasados" value="1" />}
          <select name="cliente" defaultValue={clientFilter} className="input !w-auto" aria-label="Cliente">
            <option value="">Todos os clientes</option>
            {ds.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select name="situacao" defaultValue={situacao} className="input !w-auto" aria-label="Situação">
            <option value="">Todas as situações</option>
            {STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
          </select>
          <DateInput name="dia" defaultValue={dia} className="input !w-36" ariaLabel="Só este dia" />
          <button className="btn btn-ghost">Filtrar</button>
        </form>
      </div>

      {lateAll.length > 0 && !atrasados && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <span className="font-semibold text-amber-300">{lateAll.length} post(s) atrasado(s)</span> (ainda Planejado ou Agendado com data passada){" "}
          <Link href={url({ ...base, atrasados: "1" })} className="font-semibold underline">Ver atrasados</Link>
        </div>
      )}
      {atrasados && <div className="rounded-lg border border-line px-3 py-2 text-sm">Mostrando os atrasados de todas as semanas. <Link href={url({ ...base, semana: weekStart(today) })} className="font-semibold underline">Voltar para a semana</Link></div>}
      <p className="text-sm font-semibold text-navy">{label}: {posts.length} post(s){byStatus.length > 0 && <span className="font-normal text-slate-600"> · {byStatus.map(([st, n]) => `${n} ${st.toLowerCase()}`).join(", ")}</span>}</p>

      <div className="card overflow-x-auto !p-0">
        <table className="w-full min-w-[980px]">
          <thead><tr>{["Data", "Cliente", "Formato", "Tema", "Redes", "Resumo", "Criado por", "Status", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>
            {posts.length === 0 && <tr><td className="td text-slate-500" colSpan={9}>Nenhum post {atrasados ? "atrasado" : dia ? "neste dia" : "nesta semana"}{clientFilter ? " para este cliente" : ""}{situacao ? ` com situação “${situacao}”` : ""}.</td></tr>}
            {posts.map((p) => (
              <tr key={p.id} className="hover:bg-accent/5">
                <td className="td whitespace-nowrap">{diaSemana(p.post_date)} {fmtDiaMes(p.post_date)}</td>
                <td className="td font-medium">{nameOf.get(p.client_id)}</td>
                <td className="td">{p.format ?? "—"}</td>
                <td className="td">{p.theme ?? "—"}</td>
                <td className="td">{netsOf(p.id).join(", ") || <span className="text-red-600">nenhuma</span>}</td>
                <td className="td max-w-xs truncate" title={p.summary ?? ""}>{p.summary}</td>
                <td className="td whitespace-nowrap text-xs" title={authors.get(p.id)?.updated_by ? `Última edição: ${names[authors.get(p.id)!.updated_by!] ?? "Usuário"}` : undefined}>
                  <Author name={authors.get(p.id)?.created_by ? names[authors.get(p.id)!.created_by!] ?? "Usuário" : null} label="Criado por" />
                </td>
                <td className="td"><StatusSelect id={p.id} status={p.status} /></td>
                <td className="td whitespace-nowrap">
                  {p.link && <a href={p.link} target="_blank" rel="noopener noreferrer" className="mr-3 text-accent underline">link</a>}
                  <Link href={`/postagens/${p.id}?voltar=${encodeURIComponent(back)}`} className="font-semibold text-navy underline">editar</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Posts fora desta semana aparecem navegando pelas setas. Semana: segunda a domingo (America/Sao_Paulo).</p>
    </div>
  );
}
export const dynamic = "force-dynamic";
