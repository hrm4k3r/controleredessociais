"use client";
import { useState, useTransition } from "react";
import { buscarDaMeta } from "@/app/(app)/meta/actions";

const FIELDS = ["followers", "views", "reach", "interactions", "clicks", "calls", "directions", "website_clicks", "chat_clicks", "bookings"] as const;

/** Botão que busca os números do período na Meta e preenche os campos do formulário (sem salvar: a pessoa confere e salva). */
export default function MetaFill({ kind, start }: { kind: "week" | "month"; start: string }) {
  const [pending, run] = useTransition();
  const [msg, setMsg] = useState<{ text: string; warn?: string[]; error?: boolean } | null>(null);
  const go = () => run(async () => {
    setMsg(null);
    const r = await buscarDaMeta(kind, start);
    if (!r.ok) { setMsg({ text: r.error, error: true }); return; }
    let n = 0;
    let vazios = 0;
    document.querySelectorAll<HTMLInputElement>("input.ring-amber-400").forEach((el) => el.classList.remove("ring-2", "ring-amber-400", "bg-amber-50"));
    for (const [key, vals] of Object.entries(r.values)) {
      const [client, network] = key.split("|");
      for (const f of FIELDS) {
        const v = vals[f];
        const el = document.querySelector<HTMLInputElement>(`input[name="m|${client}|${network}|${f}"]`);
        if (!el) continue;
        if (v == null) {
          // Conta ligada, mas a rede não entregou o número: destaca em amarelo se continuar vazio, para lançar à mão.
          if (el.value.trim() === "") { el.classList.add("ring-2", "ring-amber-400", "bg-amber-50"); vazios++; }
          continue;
        }
        el.classList.remove("ring-amber-400", "bg-amber-50");
        el.value = String(v);
        el.classList.add("ring-2", "ring-accent");
        el.dispatchEvent(new Event("input", { bubbles: true }));
        n++;
      }
    }
    setMsg({ text: `${n} campo(s) preenchido(s) em ${r.contas} conta(s) ligada(s). Confira e clique em Salvar.${vazios ? ` ${vazios} campo(s) em amarelo ficaram vazios: lance à mão.` : ""}`, warn: r.avisos });
  });
  return (
    <div className="space-y-2 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={go} disabled={pending} className="btn btn-accent">{pending ? "Buscando…" : "⬇ Buscar das redes (Meta, Pinterest, YouTube e Google)"}</button>
        <span className="text-xs text-slate-500">Preenche só os campos das contas ligadas, destacados em roxo; em amarelo ficam os que a rede não entregou. Nada é salvo até você clicar em Salvar. Seguidores = valor de agora.</span>
      </div>
      {msg && <p className={`text-sm font-medium ${msg.error ? "text-red-700" : "text-green-700"}`}>{msg.text}</p>}
      {msg?.warn && msg.warn.length > 0 && (
        <details className="text-xs text-slate-600"><summary className="cursor-pointer font-semibold">Avisos ({msg.warn.length})</summary><ul className="mt-1 list-disc pl-5">{msg.warn.map((w) => <li key={w}>{w}</li>)}</ul></details>
      )}
    </div>
  );
}
