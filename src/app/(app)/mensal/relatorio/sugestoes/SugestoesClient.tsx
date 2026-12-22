"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { gerar, lerResposta, criar, type CriarResult, type GerarState } from "./actions";
import { fmtData } from "@/lib/dates";
import { outrosCitados } from "@/lib/client-mentions";

export default function SugestoesClient({ clientId, clientName, outros, month, pedido, hasKey }: { clientId: string; clientName: string; outros: string[]; month: string; pedido: string; hasKey: boolean }) {
  const [gen, runGen, genPending] = useActionState<GerarState, FormData>(gerar, null);
  const [rd, runRead, readPending] = useActionState<GerarState, FormData>(lerResposta, null);
  const [copied, setCopied] = useState(false);
  const [negocio, setNegocio] = useState("");
  const key = `negocio:${clientId}`;
  useEffect(() => { try { setNegocio(localStorage.getItem(key) ?? ""); } catch {} }, [key]);
  const onNegocio = (v: string) => { setNegocio(v); try { localStorage.setItem(key, v); } catch {} };
  const full = negocio.trim() ? `SOBRE O NEGÓCIO DO CLIENTE (leve isto em conta acima das datas comemorativas): ${negocio.trim()}\n\n${pedido}` : pedido;
  const state = rd?.ok || !gen ? rd ?? gen : gen; // mostra o resultado mais recente disponível
  const copy = async () => {
    try { await navigator.clipboard.writeText(full); setCopied(true); setTimeout(() => setCopied(false), 3000); } catch { setCopied(false); }
  };
  return (
    <div className="space-y-5">
      <div className="card space-y-3">
        <h2 className="font-bold text-navy">1. Copie o pedido e cole no Claude</h2>
        <p className="text-sm text-slate-600">O pedido já leva os números do mês, as publicações e as datas importantes do mês seguinte. Abra uma conversa nova em <b>claude.ai</b>, cole e envie.</p>
        <label className="block text-sm"><span className="font-medium text-navy">Sobre o negócio do cliente (opcional, fica salvo neste navegador)</span>
          <textarea value={negocio} onChange={(e) => onNegocio(e.target.value)} rows={2} placeholder="Ex.: loja de ferro-velho e sucata; público: empresas e construtores; não faz sentido focar em Natal, Dia das Mães etc." className="input mt-1" />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-accent" onClick={copy}>{copied ? "Copiado ✔" : "Copiar pedido"}</button>
          <a className="btn btn-ghost" href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Abrir o Claude</a>
        </div>
        <details className="text-sm"><summary className="cursor-pointer text-accent">Ver o pedido</summary><textarea readOnly value={full} rows={10} className="input mt-2 font-mono text-xs" /></details>
      </div>
      <form action={runRead} className="card space-y-3">
        <h2 className="font-bold text-navy">2. Cole a resposta do Claude aqui</h2>
        <input type="hidden" name="client_id" value={clientId} />
        <input type="hidden" name="month" value={month} />
        <textarea name="resposta" rows={8} placeholder="Cole a resposta inteira (o JSON que o Claude devolveu)" className="input font-mono text-xs" />
        <button className="btn btn-accent" disabled={readPending}>{readPending ? "Lendo…" : "Ler resposta"}</button>
      </form>
      {hasKey && (
        <form action={runGen} className="card flex flex-wrap items-center gap-3">
          <input type="hidden" name="client_id" value={clientId} />
          <input type="hidden" name="month" value={month} />
          <button className="btn btn-ghost" disabled={genPending}>{genPending ? "Gerando…" : "Ou gerar direto com a IA (API)"}</button>
        </form>
      )}
      {state && !state.ok && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">{state.error}</div>}
      {state?.ok && <Result key={JSON.stringify(state.sugestoes).length + state.next} clientId={state.clientId} clientName={clientName} outros={outros} s={state.sugestoes} />}
    </div>
  );
}

function Result({ clientId, clientName, outros, s }: { clientId: string; clientName: string; outros: string[]; s: NonNullable<Extract<GerarState, { ok: true }>>["sugestoes"] }) {
  const [t, setT] = useState<boolean[]>(() => s.tarefas.map(() => true));
  const [p, setP] = useState<boolean[]>(() => s.posts.map(() => true));
  const [res, setRes] = useState<CriarResult | null>(null);
  const [busy, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const toggle = (arr: boolean[], set: (v: boolean[]) => void, i: number) => set(arr.map((v, j) => (j === i ? !v : v)));
  const nSel = t.filter(Boolean).length + p.filter(Boolean).length;
  const confirm = () => { setAsking(false); start(async () => setRes(await criar({ clientId, tarefas: s.tarefas.filter((_, i) => t[i]), posts: s.posts.filter((_, i) => p[i]) }))); };
  const selecionados = [...s.tarefas.filter((_, i) => t[i]).map((x) => `${x.titulo} ${x.notas}`), ...s.posts.filter((_, i) => p[i]).map((x) => `${x.resumo} ${x.notas}`)];
  const citados = outrosCitados(outros, selecionados);
  return (
    <div className="space-y-5">
      <div className="card space-y-2">
        <h2 className="font-bold text-navy">Análise do mês</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">{s.analise.map((a, i) => <li key={i}>{a}</li>)}</ul>
      </div>
      <div className="card space-y-3">
        <h2 className="font-bold text-navy">Tarefas sugeridas ({s.tarefas.length})</h2>
        {s.tarefas.length === 0 && <p className="text-sm text-slate-500">Nenhuma tarefa sugerida.</p>}
        {s.tarefas.map((x, i) => (
          <label key={i} className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm">
            <input type="checkbox" className="mt-1 h-4 w-4" checked={t[i]} onChange={() => toggle(t, setT, i)} />
            <span><b>{x.titulo}</b>{x.prazo && <span className="ml-2 text-xs text-slate-500">prazo {fmtData(x.prazo)}</span>}<br /><span className="whitespace-pre-line text-slate-600">{x.notas}</span></span>
          </label>
        ))}
      </div>
      <div className="card space-y-3">
        <h2 className="font-bold text-navy">Posts sugeridos ({s.posts.length})</h2>
        {s.posts.length === 0 && <p className="text-sm text-slate-500">Nenhum post sugerido.</p>}
        {s.posts.map((x, i) => (
          <label key={i} className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm">
            <input type="checkbox" className="mt-1 h-4 w-4" checked={p[i]} onChange={() => toggle(p, setP, i)} />
            <span><b>{fmtData(x.data)}</b> · {x.formato}{x.tema && ` · ${x.tema}`}{x.redes.length > 0 && ` · ${x.redes.join(", ")}`}<br />{x.resumo}<br /><span className="text-slate-500">{x.notas}</span></span>
          </label>
        ))}
      </div>
      <div className="card flex flex-wrap items-center gap-3">
        <button className="btn btn-accent" disabled={busy || nSel === 0 || res?.ok === true} onClick={() => setAsking(true)}>{busy ? "Criando…" : `Criar ${nSel} selecionado${nSel === 1 ? "" : "s"} no painel`}</button>
        <span className="text-sm text-slate-600">Tarefas entram em “A fazer” e posts como “Planejado”. Dá para editar tudo depois.</span>
        {res?.ok && <span className="text-sm font-medium text-green-700">Criado: {res.tarefas} tarefa(s) e {res.posts} post(s). <Link className="underline" href="/tarefas">Ver tarefas</Link> · <Link className="underline" href="/postagens">Ver postagens</Link></span>}
        {res && !res.ok && <span className="text-sm font-medium text-red-700">{res.error}</span>}
        {asking && (
          <div role="alertdialog" aria-label="Confirmar cliente" className="w-full space-y-2 rounded-lg border-2 border-accent bg-surface p-3">
            <p className="text-sm font-semibold text-navy">Vai criar {s.tarefas.filter((_, i) => t[i]).length} tarefa(s) e {s.posts.filter((_, i) => p[i]).length} post(s) no cliente <span className="rounded bg-accent px-1.5 py-0.5 text-white">{clientName}</span>. Confere?</p>
            {citados.length > 0 && <p className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-sm text-amber-900">Atenção: o texto cita {citados.join(", ")}. Se o pedido era de outro cliente, cancele e abra o relatório do cliente certo.</p>}
            <div className="flex gap-2">
              <button className="btn btn-accent" onClick={confirm}>Sim, criar em {clientName}</button>
              <button className="btn btn-ghost" onClick={() => setAsking(false)}>Cancelar</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
