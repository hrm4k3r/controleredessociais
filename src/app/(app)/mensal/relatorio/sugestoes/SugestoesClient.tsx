"use client";
import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { gerar, criar, type CriarResult, type GerarState } from "./actions";
import { fmtData } from "@/lib/dates";

export default function SugestoesClient({ clientId, month, hasKey }: { clientId: string; month: string; hasKey: boolean }) {
  const [state, run, pending] = useActionState<GerarState, FormData>(gerar, null);
  return (
    <div className="space-y-5">
      <form action={run} className="card flex flex-wrap items-center gap-3">
        <input type="hidden" name="client_id" value={clientId} />
        <input type="hidden" name="month" value={month} />
        <button className="btn btn-accent" disabled={pending || !hasKey}>{pending ? "Lendo os números e pensando…" : state?.ok ? "Gerar de novo" : "Gerar sugestões com IA"}</button>
        <span className="text-sm text-slate-600">A IA lê os números do mês, as publicações e as datas importantes do mês seguinte. Nada é criado sem a sua confirmação.</span>
      </form>
      {!hasKey && <div className="rounded-lg border border-yellow-300 bg-yellow-50 p-3 text-sm">Falta configurar a chave da IA. Na Vercel, crie a variável <code>ANTHROPIC_API_KEY</code> e faça o redeploy.</div>}
      {state && !state.ok && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">{state.error}</div>}
      {state?.ok && <Result key={JSON.stringify(state.sugestoes).length + state.next} clientId={state.clientId} s={state.sugestoes} />}
    </div>
  );
}

function Result({ clientId, s }: { clientId: string; s: NonNullable<Extract<GerarState, { ok: true }>>["sugestoes"] }) {
  const [t, setT] = useState<boolean[]>(() => s.tarefas.map(() => true));
  const [p, setP] = useState<boolean[]>(() => s.posts.map(() => true));
  const [res, setRes] = useState<CriarResult | null>(null);
  const [busy, start] = useTransition();
  const toggle = (arr: boolean[], set: (v: boolean[]) => void, i: number) => set(arr.map((v, j) => (j === i ? !v : v)));
  const nSel = t.filter(Boolean).length + p.filter(Boolean).length;
  const confirm = () => start(async () => setRes(await criar({ clientId, tarefas: s.tarefas.filter((_, i) => t[i]), posts: s.posts.filter((_, i) => p[i]) })));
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
            <span><b>{x.titulo}</b>{x.prazo && <span className="ml-2 text-xs text-slate-500">prazo {fmtData(x.prazo)}</span>}<br /><span className="text-slate-600">{x.notas}</span></span>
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
        <button className="btn btn-accent" disabled={busy || nSel === 0 || res?.ok === true} onClick={confirm}>{busy ? "Criando…" : `Criar ${nSel} selecionado${nSel === 1 ? "" : "s"} no painel`}</button>
        <span className="text-sm text-slate-600">Tarefas entram em “A fazer” e posts como “Planejado”. Dá para editar tudo depois.</span>
        {res?.ok && <span className="text-sm font-medium text-green-700">Criado: {res.tarefas} tarefa(s) e {res.posts} post(s). <Link className="underline" href="/tarefas">Ver tarefas</Link> · <Link className="underline" href="/postagens">Ver postagens</Link></span>}
        {res && !res.ok && <span className="text-sm font-medium text-red-700">{res.error}</span>}
      </div>
    </div>
  );
}
