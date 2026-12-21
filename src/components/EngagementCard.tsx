"use client";
import { useState, useTransition } from "react";
import { bumpEngagement, saveEngagementNote } from "@/app/(app)/engajamento/actions";
import { FIELDS, LABELS, TARGETS, type EngField } from "@/lib/engagement";

type Initial = Record<EngField, number> & { notes: string };

/** Cartão de um cliente no dia: contadores com + e − (salvam ao clicar) e a observação do dia. */
export default function EngagementCard({ clientId, name, day, initial }: { clientId: string; name: string; day: string; initial: Initial }) {
  const [v, setV] = useState<Record<EngField, number>>({ comments: initial.comments, groups: initial.groups, replies: initial.replies, dms: initial.dms });
  const [notes, setNotes] = useState(initial.notes);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const goal = TARGETS.comments ?? 0;
  const done = v.comments >= goal;

  const bump = (f: EngField, d: 1 | -1) => start(async () => {
    setErr(null);
    const r = await bumpEngagement(clientId, day, f, d);
    if (r.ok) setV((p) => ({ ...p, [f]: r.value })); else setErr(r.error);
  });
  const saveNote = () => start(async () => {
    setErr(null);
    const r = await saveEngagementNote(clientId, day, notes);
    if (!r.ok) setErr(r.error);
  });

  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-navy">{name}</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${done ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"}`}>
          {done ? "✓ Meta do dia cumprida" : `Comentários: ${v.comments} de ${goal}`}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {FIELDS.map((f) => {
          const t = TARGETS[f];
          const pct = t ? Math.min(100, Math.round((v[f] / t) * 100)) : null;
          return (
            <div key={f} className="rounded-lg border border-line p-2" title={LABELS[f].hint}>
              <div className="text-xs font-semibold text-slate-600">{LABELS[f].title}</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <button type="button" disabled={pending || v[f] === 0} onClick={() => bump(f, -1)} className="btn btn-ghost !px-3 !py-1" aria-label={`Menos um: ${LABELS[f].title}`}>−</button>
                <span className="text-2xl font-bold tabular-nums text-navy">{v[f]}{t ? <span className="text-sm font-normal text-slate-500"> / {t}</span> : null}</span>
                <button type="button" disabled={pending} onClick={() => bump(f, 1)} className="btn !px-3 !py-1" aria-label={`Mais um: ${LABELS[f].title}`}>+</button>
              </div>
              {pct != null && <div className="mt-2 h-1.5 overflow-hidden rounded bg-slate-200/30"><div className={`h-full ${pct >= 100 ? "bg-green-500" : "bg-[#b455d0]"}`} style={{ width: `${pct}%` }} /></div>}
            </div>
          );
        })}
      </div>
      <input
        value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={saveNote} maxLength={1000}
        placeholder="Observações do dia (perfis e grupos usados, quem responder amanhã…)" className="input" aria-label={`Observações de ${name}`}
      />
      {err && <p className="text-sm font-medium text-red-700">{err}</p>}
    </section>
  );
}
