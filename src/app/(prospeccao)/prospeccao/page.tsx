import { Fragment } from "react";
import { createClient } from "@/lib/supabase/server";
import { ErrorBox } from "@/components/ui";
import { one } from "@/lib/params";
import { fmtData, todayISO } from "@/lib/dates";
import { COLOR_LABEL, COLOR_ORDER, STATUSES, classify, hasWrongData, phoneKind, telLink, whatsappLink, type Color, type ProspectInput, type Status } from "@/lib/prospeccao";
import { FIT_LABEL, analyze, buildMessage, fitOf } from "@/lib/prospeccao-msg";
import { importarCsv, salvarContato } from "./actions";
import CopyButton from "./CopyButton";

export const dynamic = "force-dynamic";

type Row = ProspectInput & { id: string; list_name: string; status: Status; notes: string | null; contacted_at: string | null; next_contact: string | null };
const COLS = "id,list_name,name,address,neighborhood,rating,reviews,phone,instagram,facebook,website,kind,audience,strengths,weaknesses,presence,responds_reviews,status,notes,contacted_at,next_contact";
const ERR: Record<string, string> = {
  arquivo: "Escolha um arquivo CSV.", tamanho: "O arquivo passa de 2 MB.", vazio: "Não encontrei empresas nesse arquivo.",
  colunas: "Não consegui ler o cabeçalho do arquivo.", banco: "Não consegui salvar os contatos.", org: "Organização não encontrada.",
};
const BADGE: Record<Color, string> = {
  verde: "bg-green-500/20 text-green-300 border-green-500/40",
  amarelo: "bg-yellow-500/20 text-yellow-200 border-yellow-500/40",
  vermelho: "bg-red-500/20 text-red-300 border-red-500/40",
};
const DOT: Record<Color, string> = { verde: "bg-green-400", amarelo: "bg-yellow-300", vermelho: "bg-red-400" };

export default async function Prospeccao({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const cor = one(sp.cor) ?? "";
  const status = one(sp.status) ?? "abertos";
  const lista = one(sp.lista) ?? "";
  const encaixe = one(sp.encaixe) ?? "";
  const q = (one(sp.q) ?? "").trim().toLowerCase();
  const sb = await createClient();
  const { data, error } = await sb.from("prospects").select(COLS).limit(5000);
  if (error) {
    return (
      <div className="space-y-4">
        <h1 className="page-title">Prospecção de clientes</h1>
        <div className="card text-sm">Falta rodar a migração <code>20261215000001_prospeccao.sql</code> no Supabase (SQL Editor) e recarregar.</div>
      </div>
    );
  }
  const all = ((data ?? []) as Row[]).map((r) => ({ ...r, ...classify(r) }));
  const lists = [...new Set(all.map((r) => r.list_name))].sort();
  const open = (r: Row) => r.status !== "fechado" && r.status !== "descartado";
  const base = all.filter((r) => (!lista || r.list_name === lista) && (!encaixe || fitOf(r) === encaixe) && (status === "todos" ? true : status === "abertos" ? open(r) : r.status === status)
    && (!q || `${r.name} ${r.neighborhood ?? ""} ${r.kind ?? ""}`.toLowerCase().includes(q)));
  const counts = (c: Color) => base.filter((r) => r.color === c).length;
  const rows = base.filter((r) => !cor || r.color === cor)
    .sort((a, b) => COLOR_ORDER[a.color] - COLOR_ORDER[b.color] || b.score - a.score || a.name.localeCompare(b.name));
  const today = todayISO();
  const due = all.filter((r) => r.next_contact && r.next_contact <= today && open(r)).sort((a, b) => a.next_contact!.localeCompare(b.next_contact!));
  const keep = new URLSearchParams(Object.entries({ cor, status, lista, encaixe, q }).filter(([, v]) => v) as [string, string][]).toString();
  const back = `/prospeccao${keep ? `?${keep}` : ""}`;
  const erro = one(sp.erro);
  const novos = one(sp.novos);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Prospecção de clientes</h1>
        <p className="text-sm text-slate-600">Importe o CSV levantado, veja quem abordar primeiro e acompanhe a conversa. Verde = melhor para abordar; amarelo = vale tentar; vermelho = baixa prioridade.</p>
      </div>
      <ErrorBox text={erro ? `${ERR[erro] ?? "Erro ao importar."}${one(sp.detalhe) ? ` ${one(sp.detalhe)}` : ""}` : undefined} />
      {novos != null && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm font-medium text-green-800">
          Lista “{one(sp.lista)}”: {novos} contato(s) novo(s), {one(sp.atualizados)} já existente(s) atualizado(s){Number(one(sp.ignorados)) > 0 ? `, ${one(sp.ignorados)} linha(s) ignorada(s)` : ""}.
        </div>
      )}

      <details className="card" open={all.length === 0}>
        <summary className="cursor-pointer font-semibold text-navy">+ Importar CSV</summary>
        <form action={importarCsv} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm"><span className="label">Arquivo (.csv)</span><input type="file" name="file" accept=".csv,text/csv" required className="input" /></label>
          <label className="text-sm"><span className="label">Nome da lista (opcional)</span><input name="list_name" placeholder="Ex.: Eletricistas São Lourenço" className="input !w-72" /></label>
          <button className="btn btn-accent">Importar</button>
          <p className="basis-full text-xs text-slate-500">Colunas lidas pelo nome: Nome da empresa, Endereço, Bairro, Nota, Avaliações, Telefone, WhatsApp, Instagram, Site, Tipo de negócio, Público-alvo, Pontos fortes/fracos, Presença digital, Responde avaliações. Importar de novo não duplica (mesmo nome + telefone): atualiza os dados e mantém status e anotações.</p>
        </form>
      </details>

      {due.length > 0 && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-3 text-sm">
          <div className="font-semibold text-amber-300">Retornos para fazer: {due.length}</div>
          <ul className="mt-2 space-y-1">
            {due.map((r) => {
              const w = whatsappLink(r.phone), t = telLink(r.phone);
              const days = Math.round((Date.parse(today) - Date.parse(r.next_contact!)) / 86400000);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold">{r.name}</span>
                  <span className={days > 0 ? "text-red-400" : "text-amber-300"}>{days > 0 ? `atrasado ${days} dia(s) (${fmtData(r.next_contact!)})` : "hoje"}</span>
                  {r.notes && <span className="text-xs text-slate-500">{r.notes}</span>}
                  <span className="flex gap-3 text-xs font-semibold">
                    {w && <a href={w} target="_blank" rel="noopener noreferrer" className="text-green-400 underline">WhatsApp ↗</a>}
                    {t && <a href={t} className="underline">Ligar</a>}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <form method="get" className="flex flex-wrap items-center gap-2">
        <select name="lista" defaultValue={lista} className="input !w-auto" aria-label="Lista"><option value="">Todas as listas</option>{lists.map((l) => <option key={l} value={l}>{l}</option>)}</select>
        <select name="cor" defaultValue={cor} className="input !w-auto" aria-label="Cor"><option value="">Todas as cores</option>{(["verde", "amarelo", "vermelho"] as Color[]).map((c) => <option key={c} value={c}>{COLOR_LABEL[c]}</option>)}</select>
        <select name="encaixe" defaultValue={encaixe} className="input !w-auto" aria-label="Encaixe no Mestre Já"><option value="">Todos os encaixes</option><option value="sim">{FIT_LABEL.sim}</option><option value="talvez">{FIT_LABEL.talvez}</option><option value="fora">{FIT_LABEL.fora}</option></select>
        <select name="status" defaultValue={status} className="input !w-auto" aria-label="Situação"><option value="abertos">Em aberto</option>{STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}<option value="todos">Todos</option></select>
        <input name="q" defaultValue={q} placeholder="Buscar nome, bairro ou tipo" className="input !w-64" />
        <button className="btn btn-ghost">Filtrar</button>
        <div className="ml-auto flex gap-2 text-sm font-semibold">
          {(["verde", "amarelo", "vermelho"] as Color[]).map((c) => <span key={c} className={`rounded-full border px-3 py-1 ${BADGE[c]}`}>{COLOR_LABEL[c]}: {counts(c)}</span>)}
        </div>
      </form>

      <div className="card !p-0 md:overflow-x-auto max-md:border-0 max-md:bg-transparent max-md:shadow-none">
        <table className="w-full max-md:block md:min-w-[1200px]">
          <thead className="max-md:hidden"><tr>{["Cor", "Empresa", "Nota", "Contato", "Por que essa cor", "Acompanhamento"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody className="max-md:block">
            {rows.length === 0 && <tr className="max-md:block"><td colSpan={6} className="td text-slate-500 max-md:block">{all.length === 0 ? "Nenhuma empresa ainda. Importe um CSV acima." : "Nenhuma empresa com esses filtros."}</td></tr>}
            {rows.map((r) => {
              const canPitch = !!r.phone && !hasWrongData(r.weaknesses);
              const an = analyze(r), msg = canPitch ? buildMessage(r) : "";
              const wa = whatsappLink(r.phone, msg || undefined), tel = telLink(r.phone);
              const late = r.next_contact && r.next_contact <= today && open(r);
              return (
                <Fragment key={r.id}>
                <tr className="align-top border-b-0 max-md:mt-3 max-md:block max-md:rounded-t-xl max-md:border max-md:border-b-0 max-md:border-line max-md:bg-surface max-md:px-1 max-md:pt-2">
                  <td className="td max-md:block max-md:border-b-0 max-md:py-1"><span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold ${BADGE[r.color]}`}><span className={`h-2.5 w-2.5 rounded-full ${DOT[r.color]}`} />{COLOR_LABEL[r.color]}</span></td>
                  <td className="td max-w-64 max-md:block max-md:max-w-none max-md:border-b-0 max-md:py-1">
                    <div className="font-semibold">{r.name}</div>
                    <div className="text-xs text-slate-500">{[r.kind, r.neighborhood, r.list_name].filter(Boolean).join(" · ")}</div>
                    {r.address && <div className="text-xs text-slate-500">{r.address}</div>}
                  </td>
                  <td className="td whitespace-nowrap max-md:block max-md:border-b-0 max-md:py-1">{r.rating != null ? `★ ${String(r.rating).replace(".", ",")}` : "—"}<div className="text-xs text-slate-500">{r.reviews != null ? `${r.reviews} aval.` : "sem aval."}</div></td>
                  <td className="td whitespace-nowrap text-sm max-md:block max-md:whitespace-normal max-md:border-b-0 max-md:py-1">
                    {r.phone ? <div>{r.phone} <span className="text-xs text-slate-500">({phoneKind(r.phone)})</span></div> : <div className="text-slate-500">sem telefone</div>}
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold">
                      {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="text-green-400 underline">WhatsApp ↗</a>}
                      {tel && <a href={tel} className="underline">Ligar</a>}
                      {r.instagram && <a href={r.instagram} target="_blank" rel="noopener noreferrer" className="underline">Instagram ↗</a>}
                      {r.facebook && <a href={r.facebook} target="_blank" rel="noopener noreferrer" className="underline">Facebook ↗</a>}
                      {r.website && <a href={r.website} target="_blank" rel="noopener noreferrer" className="underline">Site ↗</a>}
                    </div>
                  </td>
                  <td className="td max-w-72 text-xs text-slate-500 max-md:block max-md:max-w-none max-md:border-b-0 max-md:py-1">
                    <ul className="list-disc pl-4">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
                    {r.weaknesses && <div className="mt-1"><b>Pontos fracos:</b> {r.weaknesses}</div>}
                    {r.strengths && <div className="mt-1"><b>Pontos fortes:</b> {r.strengths}</div>}
                  </td>
                  <td className="td min-w-72 max-md:block max-md:min-w-0 max-md:border-b-0 max-md:py-1">
                    <form action={salvarContato} className="space-y-1">
                      <input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={back} />
                      <div className="flex gap-2">
                        <select name="status" defaultValue={r.status} className="input !w-auto !py-1 text-xs" aria-label="Situação">{STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
                        <input type="date" name="next_contact" defaultValue={r.next_contact ?? ""} className="input !w-auto !py-1 text-xs" aria-label="Próximo contato" title="Próximo contato" />
                      </div>
                      <input name="notes" defaultValue={r.notes ?? ""} placeholder="Anotação (o que foi conversado)" className="input !py-1 text-xs" />
                      <div className="flex items-center justify-between text-xs">
                        <button className="btn !px-3 !py-1 text-xs">Salvar</button>
                        <span className={late ? "font-semibold text-red-400" : "text-slate-500"}>{late ? `Retornar (${fmtData(r.next_contact!)})` : r.contacted_at ? `Contatado em ${fmtData(r.contacted_at)}` : ""}</span>
                      </div>
                    </form>
                  </td>
                </tr>
                  <tr className="align-top max-md:block max-md:rounded-b-xl max-md:border max-md:border-t-0 max-md:border-line max-md:bg-surface max-md:px-1 max-md:pb-2">
                    <td colSpan={6} className="td !pt-0 text-xs max-md:block max-md:border-b-0">
                      <details>
                        <summary className="cursor-pointer font-semibold text-navy">{canPitch ? "Ver análise e mensagem" : "Ver análise"}</summary>
                        <div className="mt-2 grid gap-4 md:grid-cols-2">
                          <div className="space-y-2">
                            <div className={an.fit === "fora" ? "font-semibold text-amber-600" : "font-semibold text-green-500"}>{FIT_LABEL[an.fit]}</div>
                            {an.positives.length > 0 && <div><b>Pontos positivos</b><ul className="list-disc pl-4">{an.positives.map((x) => <li key={x}>{x}</li>)}</ul></div>}
                            {an.improvements.length > 0 && <div><b>Pontos de melhora</b><ul className="list-disc pl-4">{an.improvements.map((x) => <li key={x}>{x}</li>)}</ul></div>}
                            <div className="text-slate-500">{canPitch ? an.approach : "Contato sem telefone ou com dado errado: não abordar."}</div>
                          </div>
                          {canPitch && (
                            <div className="space-y-2">
                              <textarea readOnly rows={14} value={msg} className="input w-full text-xs" aria-label="Mensagem pronta" />
                              <div className="flex flex-wrap items-center gap-3">
                                <CopyButton text={msg} />
                                {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="font-semibold text-green-400 underline">Enviar no WhatsApp ↗</a>}
                              </div>
                            </div>
                          )}
                        </div>
                      </details>
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
