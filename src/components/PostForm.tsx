"use client";
import SubmitButton from "@/components/SubmitButton";
import { useState } from "react";
import DateInput from "@/components/DateInput";
import FormatPicker from "@/components/FormatPicker";
import { allowsMultiFormat, normalizeFormat } from "@/lib/format";
import { STATUSES } from "@/lib/constants";

type Props = {
  action: (fd: FormData) => void | Promise<void>;
  clients: { id: string; name: string }[];
  accountsByClient: Record<string, string[]>;
  formats: string[];
  themes: string[];
  today: string;
  initial?: { id?: string; post_date: string; client_id: string; status: string; format: string | null; theme: string | null; summary: string | null; link: string | null; notes: string | null; networks: string[] };
  submitLabel?: string;
  defaultClientId?: string;
  /** Lista de Postagens (com semana e cliente filtrados) para onde voltar depois de salvar. */
  back?: string;
};

export default function PostForm({ action, clients, accountsByClient, formats, themes, today, initial, submitLabel = "Salvar post", defaultClientId, back }: Props) {
  const [clientId, setClientId] = useState(initial?.client_id ?? defaultClientId ?? clients[0]?.id ?? "");
  const [sel, setSel] = useState<string[]>(initial?.networks ?? []);
  const [format, setFormat] = useState(initial?.format ?? "");
  const multi = allowsMultiFormat(sel);
  const nets = accountsByClient[clientId] ?? [];
  const toggle = (n: string) => setSel((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]));
  return (
    <form action={action} className="space-y-4">
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      {back && <input type="hidden" name="back" value={back} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="label">Data</label>
          <DateInput name="post_date" required defaultValue={initial?.post_date ?? today} />
        </div>
        <div>
          <label className="label">Cliente</label>
          <select name="client_id" value={clientId} onChange={(e) => { setClientId(e.target.value); setSel([]); }} className="input">
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Status</label>
          <select name="status" defaultValue={initial?.status ?? "Planejado"} className="input">
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className={multi ? "sm:col-span-2 lg:col-span-2" : ""}>
          <label className="label">Formato</label>
          <input type="hidden" name="format" value={normalizeFormat(format, multi) ?? ""} />
          <FormatPicker formats={formats} value={format} onChange={setFormat} multi={multi} />
          {multi && <p className="mt-1 text-xs text-slate-500">No Instagram você pode marcar mais de um (ex.: Feed e Stories no mesmo post).</p>}
        </div>
        <div>
          <label className="label">Tema</label>
          <select name="theme" defaultValue={initial?.theme ?? ""} className="input">
            <option value="">—</option>
            {themes.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <label className="label">Resumo (o que foi postado)</label>
          <input name="summary" defaultValue={initial?.summary ?? ""} className="input" />
        </div>
      </div>
      <div>
        <span className="label">Redes em que o post saiu</span>
        <div className="flex flex-wrap gap-2">
          {nets.length === 0 && <span className="text-sm text-slate-500">Este cliente não tem contas cadastradas.</span>}
          {nets.map((n) => (
            <label key={n} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${sel.includes(n) ? "border-green-600 bg-green-50 font-semibold text-green-800" : "border-line bg-surface"}`}>
              <input type="checkbox" name="net" value={n} checked={sel.includes(n)} onChange={() => toggle(n)} className="h-4 w-4" />
              {n}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">Um post em várias redes conta como 1 para a meta. Só o status “Postado” conta.</p>
      </div>
      <div>
        <label className="label">Link da postagem</label>
        <input type="url" name="link" defaultValue={initial?.link ?? ""} placeholder="https://" className="input" />
      </div>
      <div>
        <label className="label">Observações</label>
        <textarea name="notes" rows={7} defaultValue={initial?.notes ?? ""} placeholder="Roteiro, legenda, ideias, o que pedir ao cliente…" className="input min-h-32 resize-y" />
      </div>
      <SubmitButton className="btn btn-accent">{submitLabel}</SubmitButton>
    </form>
  );
}
