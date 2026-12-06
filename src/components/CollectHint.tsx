import { COLLECT_HINTS, FIELD_LABEL, type HintField } from "@/lib/collect-hints";

/** "Como coletar": dica por rede, recolhida, com onde pegar cada número. */
export default function CollectHint({ network }: { network: string }) {
  const h = COLLECT_HINTS[network];
  if (!h) return null;
  const fields = (Object.keys(FIELD_LABEL) as HintField[]).filter((f) => h.fields[f]);
  return (
    <details className="mt-1 text-xs font-normal text-slate-600">
      <summary className="cursor-pointer select-none text-accent hover:underline">Como coletar</summary>
      <div className="mt-1 w-72 space-y-1 rounded-lg border border-line bg-slate-50 p-2 leading-snug">
        <p className="font-semibold text-slate-700">{h.where}</p>
        <ul className="space-y-0.5">
          {fields.map((f) => <li key={f}><b>{FIELD_LABEL[f]}:</b> {h.fields[f]}</li>)}
        </ul>
        {h.note && <p className="text-slate-500">{h.note}</p>}
      </div>
    </details>
  );
}
