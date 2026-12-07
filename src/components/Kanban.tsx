"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import DateInput from "@/components/DateInput";
import { addDays, fmtDiaMes, spParts, spToISO, todayISO } from "@/lib/dates";
import PushToggle from "@/components/PushToggle";
import Link from "next/link";
import Author from "@/components/Author";
import FormatPicker from "@/components/FormatPicker";
import { allowsMultiFormat, normalizeFormat, splitFormats } from "@/lib/format";
import CollectedAt from "@/components/CollectedAt";
import { LS_TIMER, type Pomo } from "@/lib/pomodoro";
import { byDue, durationLabel, positionAt, TASK_COLUMNS, urgencyOf, type PostSync, type Task, type TaskStatus } from "@/lib/tasks";
import { carryOver, createTask, deleteTask, moveTask, updateTask } from "@/app/(app)/tarefas/actions";

type ClientOpt = { id: string; name: string };

const hue = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
/** "14:05" se for hoje; senão "18/11 14:05". */
const clock = (iso: string, today: string) => { const p = spParts(iso); return p.date === today ? p.time : `${p.date.slice(8)}/${p.date.slice(5, 7)} ${p.time}`; };
/** Lê data+hora de um par de campos do formulário; vazio = null (limpa). */
const whenOf = (f: FormData, k: string): string | null => spToISO(String(f.get(`${k}|date`) ?? ""), String(f.get(`${k}|time`) ?? ""));
const durationFocus = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}` : `${min}min`);
const URG = { late: { bar: "#ef4444", badge: "bg-red-100 text-red-800", label: "Atrasado ou vence hoje" }, soon: { bar: "#f59e0b", badge: "bg-yellow-100 text-yellow-800", label: "Vence em 1 ou 2 dias" }, ok: { bar: "#22c55e", badge: "bg-green-100 text-green-800", label: "Prazo folgado" } } as const;

export default function Kanban({ week, initial, clients, nextWeekHref, defaultClientId, names, formats, themes, accountsByClient }: {
  week: string; initial: Task[]; clients: ClientOpt[]; nextWeekHref: string; defaultClientId?: string; names: Record<string, string>;
  formats: string[]; themes: string[]; accountsByClient: Record<string, string[]>;
}) {
  const router = useRouter();
  const [tasks, setTasks] = useState<Task[]>(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ col: TaskStatus; index: number } | null>(null);
  const [adding, setAdding] = useState<TaskStatus | null>(null);
  const [editing, setEditing] = useState<Task | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; href?: string; warn?: boolean } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const today = todayISO();
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(LS_TIMER) ?? "null") as Pomo | null; setActiveId(s && s.phase === "focus" ? s.taskId : null); } catch { /* sem armazenamento */ }
    const onActive = (e: Event) => setActiveId((e as CustomEvent<{ taskId: string | null }>).detail.taskId);
    const onDone = (e: Event) => {
      const d = (e as CustomEvent<{ taskId: string; pomodoros: number; focus_minutes: number }>).detail;
      setTasks((cur) => cur.map((x) => (x.id === d.taskId ? { ...x, pomodoros: d.pomodoros, focus_minutes: d.focus_minutes } : x)));
    };
    window.addEventListener("pomodoro:active", onActive);
    window.addEventListener("pomodoro:done", onDone);
    return () => { window.removeEventListener("pomodoro:active", onActive); window.removeEventListener("pomodoro:done", onDone); };
  }, []);
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const col = (id: TaskStatus) => tasks.filter((t) => t.status === id).sort(byDue);
  const fail = (msg: string) => setError(msg);
  /** Aplica o resultado da geração automática de post (cartão concluído -> "Planejado"). */
  function applyPost(id: string, p: PostSync) {
    setTasks((cur) => cur.map((x) => (x.id === id ? { ...x, post_id: p.post_id ?? x.post_id, completed_by: p.completed_by, started_at: p.started_at, finished_at: p.finished_at } : x)));
    if (p.state === "created") setNotice({ text: "Post \"Planejado\" criado em Postagens a partir do cartão.", href: `/postagens/${p.post_id}` });
    else if (p.state === "no_client") setNotice({ text: "Cartão concluído sem cliente: nenhum post foi criado. Defina o cliente e salve o cartão para gerar.", warn: true });
  }

  function indexFromPointer(e: React.DragEvent<HTMLElement>): number {
    const cards = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-card]")].filter((el) => el.dataset.card !== dragId);
    return cards.filter((el) => { const r = el.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; }).length;
  }

  function drop(target: TaskStatus, index: number) {
    const t = tasks.find((x) => x.id === dragId);
    setDragId(null); setOver(null);
    if (!t) return;
    const others = col(target).filter((x) => x.id !== t.id);
    const position = positionAt(others.map((x) => x.position), index);
    if (t.status === target && position === t.position) return;
    const snapshot = tasks;
    setTasks(tasks.map((x) => (x.id === t.id ? { ...x, status: target, position } : x)));
    setError(null); setNotice(null);
    start(async () => {
      const r = await moveTask(t.id, target, position);
      if (!r.ok) { setTasks(snapshot); fail(r.error); } else applyPost(t.id, r.post);
    });
  }

  /** Botões ← / →: leva o cartão para o fim da coluna vizinha (alternativa ao arrastar em listas longas). */
  function step(t: Task, dir: -1 | 1) {
    const i = TASK_COLUMNS.findIndex((c) => c.id === t.status);
    const target = TASK_COLUMNS[i + dir]?.id;
    if (!target) return;
    const position = positionAt(col(target).map((x) => x.position), col(target).length);
    const snapshot = tasks;
    setTasks(tasks.map((x) => (x.id === t.id ? { ...x, status: target, position } : x)));
    setError(null); setNotice(null);
    start(async () => {
      const r = await moveTask(t.id, target, position);
      if (!r.ok) { setTasks(snapshot); fail(r.error); } else applyPost(t.id, r.post);
    });
  }

  /** Inicia o Pomodoro no cartão; se ainda está em "A fazer", move para "Em andamento" (grava a hora de início). */
  function focusOn(t: Task) {
    if (activeId && activeId !== t.id && !window.confirm("Já existe um foco em andamento em outro cartão. Trocar? O ciclo atual não será contado.")) return;
    if (t.status === "a_fazer") {
      const position = positionAt(col("em_andamento").map((x) => x.position), col("em_andamento").length);
      const snapshot = tasks;
      setTasks(tasks.map((x) => (x.id === t.id ? { ...x, status: "em_andamento", position } : x)));
      start(async () => {
        const r = await moveTask(t.id, "em_andamento", position);
        if (!r.ok) { setTasks(snapshot); fail(r.error); } else applyPost(t.id, r.post);
      });
    }
    window.dispatchEvent(new CustomEvent("pomodoro:start", { detail: { taskId: t.id, title: t.title } }));
  }

  async function add(status: TaskStatus, title: string, client_id: string | null, format: string | null, theme: string | null, networks: string[]) {
    const position = positionAt(col(status).map((x) => x.position), col(status).length);
    const r = await createTask({ title, client_id, status, week_start: week, position, format, theme, networks });
    if (!r.ok) return fail(r.error);
    setTasks((cur) => [...cur, r.task]);
    setError(null); setNotice(null);
    applyPost(r.task.id, r.post);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <PushToggle />
        <p className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
          <span className="font-semibold">Prazo:</span>
          {(["late", "soon", "ok"] as const).map((u) => <span key={u} className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: URG[u].bar }} />{URG[u].label}</span>)}
          <span>· ordenado pelo prazo</span>
        </p>
        </div>
        <p className="text-xs text-slate-500">Arraste os cartões entre as colunas ou use os botões ← e → do cartão. Clique em um cartão para editar. Ao concluir, o cartão vira um post "Planejado" em Postagens.</p>
        <button
          className="btn btn-ghost" disabled={busy}
          onClick={() => {
            if (!window.confirm("Levar os cartões não concluídos desta semana para a próxima?")) return;
            start(async () => { const r = await carryOver(week); if (r.ok) router.push(nextWeekHref); else fail(r.error); });
          }}
        >Levar pendentes para a próxima semana →</button>
      </div>
      {notice && (
        <div role="status" className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm font-medium ${notice.warn ? "border-yellow-300 bg-yellow-50 text-yellow-800" : "border-green-200 bg-green-50 text-green-800"}`}>
          <span>{notice.text}{notice.href && <> <Link href={notice.href} className="underline">Abrir post</Link></>}</span>
          <button className="px-1" aria-label="Fechar aviso" onClick={() => setNotice(null)}>×</button>
        </div>
      )}
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">{error}</div>}

      <div className="flex items-start gap-3 overflow-x-auto pb-3">
        {TASK_COLUMNS.map((c) => {
          const list = col(c.id);
          const visible = list.filter((t) => t.id !== dragId);
          const indicator = <div key="ind" className="h-1.5 rounded-full bg-accent" />;
          return (
            <section
              key={c.id}
              className={`w-72 shrink-0 rounded-2xl bg-slate-100 p-2 ${over?.col === c.id ? "ring-2 ring-accent/40" : ""}`}
              onDragOver={(e) => { if (!dragId) return; e.preventDefault(); const i = indexFromPointer(e); if (over?.col !== c.id || over.index !== i) setOver({ col: c.id, index: i }); }}
              onDrop={(e) => { e.preventDefault(); drop(c.id, over?.col === c.id ? over.index : visible.length); }}
            >
              <h2 className="flex items-center justify-between px-2 py-1 text-sm font-bold text-navy">
                {c.label}<span className="rounded-full bg-surface px-2 text-xs font-semibold text-slate-600">{list.length}</span>
              </h2>
              <div className="flex min-h-10 flex-col gap-2">
                {list.map((t) => {
                  const showInd = over?.col === c.id && visible[over.index]?.id === t.id;
                  const urg = urgencyOf(t.due_date, t.status, today, addDays);
                  return (
                    <div key={t.id} className="contents">
                      {showInd && indicator}
                      <article
                        data-card={t.id} draggable
                        onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", t.id); setDragId(t.id); }}
                        onDragEnd={() => { setDragId(null); setOver(null); }}
                        onClick={() => setEditing(t)}
                        className={`cursor-grab rounded-xl border border-line bg-surface p-3 text-sm shadow-sm hover:border-accent active:cursor-grabbing ${dragId === t.id ? "opacity-40" : ""}`}
                        style={urg ? { borderLeft: `4px solid ${URG[urg].bar}` } : t.client_id ? { borderLeft: `4px solid hsl(${hue(clientName.get(t.client_id) ?? t.client_id)} 65% 55%)` } : undefined}
                      >
                        <div className={t.status === "concluido" ? "text-slate-500 line-through" : "font-medium"}>{t.title}</div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                          {t.client_id && <span className="badge bg-slate-100 text-slate-700">{clientName.get(t.client_id) ?? "Cliente"}</span>}
                          {t.due_date && <span className={`badge ${urg ? URG[urg].badge : "bg-slate-100 text-slate-700"}`} title={urg ? URG[urg].label : undefined}>⏰ {fmtDiaMes(t.due_date)}</span>}
                          {splitFormats(t.format).map((f) => <span key={f} className="badge bg-slate-100 text-slate-700">{f}</span>)}
                          {t.theme && <span className="badge bg-slate-100 text-slate-700">{t.theme}</span>}
                          {t.networks?.length > 0 && <span className="badge bg-slate-100 text-slate-700" title="Redes">{t.networks.join(", ")}</span>}
                          {t.notes && <span title="Tem anotações" aria-label="Tem anotações">📝</span>}
                          {t.client_reply && <span title="Cliente respondeu" aria-label="Cliente respondeu">💬</span>}
                          {t.post_id && <Link href={`/postagens/${t.post_id}`} onClick={(e) => e.stopPropagation()} className="badge bg-blue-100 text-blue-800 hover:underline" draggable={false}>📌 Post planejado</Link>}
                        </div>
                        {(t.pomodoros ?? 0) > 0 && <div className="mt-2 text-xs text-slate-600" title="Ciclos de foco concluídos">🍅 {t.pomodoros} · {durationFocus(t.focus_minutes ?? 0)} de foco</div>}
                        {t.status !== "concluido" && (
                          <button type="button" draggable={false} onClick={(e) => { e.stopPropagation(); focusOn(t); }}
                            className={`mt-2 rounded-lg border px-2 py-1 text-xs font-semibold ${activeId === t.id ? "border-accent bg-accent/10 text-accent" : "border-line text-slate-600 hover:border-accent hover:text-accent"}`}>
                            {activeId === t.id ? "🍅 em foco" : "▶ Foco"}
                          </button>
                        )}
                        {t.started_at && (
                          <div className="mt-2 text-xs text-slate-600" title="Hora de início e de fim">
                            ▶ {clock(t.started_at, today)}{t.finished_at && <> · ■ {clock(t.finished_at, today)}{durationLabel(t.started_at, t.finished_at) && <span className="font-semibold"> · {durationLabel(t.started_at, t.finished_at)}</span>}</>}
                          </div>
                        )}
                        {!t.started_at && t.finished_at && <div className="mt-2 text-xs text-slate-600" title="Hora de fim">■ {clock(t.finished_at, today)}</div>}
                        <div className="mt-2 flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
                          {TASK_COLUMNS.findIndex((x) => x.id === c.id) > 0
                            ? <button type="button" draggable={false} disabled={busy} onClick={() => step(t, -1)} className="rounded-lg border border-line px-2 py-1 text-xs font-semibold text-slate-600 hover:border-accent hover:text-accent" title={`Mover para ${TASK_COLUMNS[TASK_COLUMNS.findIndex((x) => x.id === c.id) - 1].label}`}>← {TASK_COLUMNS[TASK_COLUMNS.findIndex((x) => x.id === c.id) - 1].label}</button>
                            : <span />}
                          {TASK_COLUMNS.findIndex((x) => x.id === c.id) < TASK_COLUMNS.length - 1
                            ? <button type="button" draggable={false} disabled={busy} onClick={() => step(t, 1)} className="rounded-lg border border-line px-2 py-1 text-xs font-semibold text-slate-600 hover:border-accent hover:text-accent" title={`Mover para ${TASK_COLUMNS[TASK_COLUMNS.findIndex((x) => x.id === c.id) + 1].label}`}>{TASK_COLUMNS[TASK_COLUMNS.findIndex((x) => x.id === c.id) + 1].label} →</button>
                            : <span />}
                        </div>
                        {(t.created_by || t.completed_by) && (
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                            {t.created_by && <Author name={names[t.created_by] ?? "Usuário"} label="Criado por" />}
                            {t.completed_by && <span className="inline-flex items-center gap-1 text-green-700">✔ <Author name={names[t.completed_by] ?? "Usuário"} label="Concluído por" /></span>}
                          </div>
                        )}
                      </article>
                    </div>
                  );
                })}
                {over?.col === c.id && over.index >= visible.length && indicator}
              </div>

              {adding === c.id ? (
                <AddCard
                  clients={clients} defaultClientId={defaultClientId} formats={formats} themes={themes} accountsByClient={accountsByClient}
                  onCancel={() => setAdding(null)}
                  onAdd={async (title, cid, fmt, th, nets) => { await add(c.id, title, cid, fmt, th, nets); }}
                />
              ) : (
                <button className="mt-2 w-full rounded-lg px-2 py-1.5 text-left text-sm text-slate-600 hover:bg-surface" onClick={() => setAdding(c.id)}>+ Adicionar cartão</button>
              )}
            </section>
          );
        })}
      </div>

      <EditDialog
        task={editing} clients={clients} names={names} formats={formats} themes={themes} accountsByClient={accountsByClient} onClose={() => setEditing(null)}
        onSave={async (t, v) => {
          const moved = v.status !== t.status;
          const position = moved ? positionAt(col(v.status).filter((x) => x.id !== t.id).map((x) => x.position), col(v.status).filter((x) => x.id !== t.id).length) : undefined;
          const r = await updateTask(t.id, { ...v, position });
          if (!r.ok) return r.error;
          setTasks((cur) => cur.map((x) => (x.id === t.id ? { ...x, ...v, ...(position != null ? { position } : {}) } : x)));
          setNotice(null);
          applyPost(t.id, r.post);
          return null;
        }}
        onDelete={async (t) => {
          const r = await deleteTask(t.id);
          if (!r.ok) return r.error;
          setTasks((cur) => cur.filter((x) => x.id !== t.id));
          return null;
        }}
      />
    </div>
  );
}

function AddCard({ clients, defaultClientId, formats, themes, accountsByClient, onAdd, onCancel }: {
  clients: ClientOpt[]; defaultClientId?: string; formats: string[]; themes: string[]; accountsByClient: Record<string, string[]>;
  onAdd: (title: string, clientId: string | null, format: string | null, theme: string | null, networks: string[]) => Promise<void>; onCancel: () => void;
}) {
  const [format, setFormat] = useState("");
  const [theme, setTheme] = useState("");
  const [title, setTitle] = useState("");
  const initialNets = (id: string) => { const a = accountsByClient[id] ?? []; return a.length === 1 ? a : []; };
  const [cid, setCid] = useState(defaultClientId ?? "");
  const [nets, setNets] = useState<string[]>(() => initialNets(defaultClientId ?? ""));
  const [pending, setPending] = useState(false);
  const multi = allowsMultiFormat(nets);
  const accts = accountsByClient[cid] ?? [];
  async function submit() {
    if (!title.trim() || pending) return;
    setPending(true);
    await onAdd(title, cid || null, normalizeFormat(format, multi), theme || null, nets);
    setPending(false);
    setTitle(""); setFormat(""); setTheme("");
  }
  return (
    <div className="mt-2 space-y-2">
      <textarea
        autoFocus rows={2} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título do cartão…" className="input resize-none"
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(); } if (e.key === "Escape") onCancel(); }}
      />
      <select value={cid} onChange={(e) => { setCid(e.target.value); setNets(initialNets(e.target.value)); }} className="input" aria-label="Cliente">
        <option value="">Sem cliente</option>
        {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {accts.length > 0 && (
        <div>
          <div className="label">Redes</div>
          <div className="flex flex-wrap gap-1.5">
            {accts.map((n) => (
              <label key={n} className="flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-sm">
                <input type="checkbox" checked={nets.includes(n)} onChange={() => setNets((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]))} className="h-4 w-4" />{n}
              </label>
            ))}
          </div>
        </div>
      )}
      <div>
        <div className="label">Formato</div>
        <FormatPicker formats={formats} value={format} onChange={setFormat} multi={multi} />
        {multi && <p className="mt-1 text-xs text-slate-500">No Instagram dá para marcar mais de um (ex.: Feed e Stories).</p>}
      </div>
      <select value={theme} onChange={(e) => setTheme(e.target.value)} className="input" aria-label="Tema"><option value="">Tema</option>{themes.map((t) => <option key={t} value={t}>{t}</option>)}</select>
      <div className="flex items-center gap-2">
        <button className="btn btn-accent" disabled={pending || !title.trim()} onClick={() => void submit()}>{pending ? "Adicionando…" : "Adicionar"}</button>
        <button className="px-2 text-sm text-slate-600 hover:underline" onClick={onCancel}>Fechar</button>
      </div>
    </div>
  );
}

type Values = { title: string; client_id: string | null; status: TaskStatus; due_date: string | null; notes: string | null; format: string | null; theme: string | null; networks: string[]; started_at: string | null; finished_at: string | null; client_reply: string | null };

function EditDialog({ task, clients, names, formats, themes, accountsByClient, onClose, onSave, onDelete }: {
  task: Task | null; clients: ClientOpt[]; names: Record<string, string>; formats: string[]; themes: string[]; accountsByClient: Record<string, string[]>; onClose: () => void;
  onSave: (t: Task, v: Values) => Promise<string | null>; onDelete: (t: Task) => Promise<string | null>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [cid, setCid] = useState("");
  const [nets, setNets] = useState<string[]>([]);
  const [format, setFormat] = useState("");
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (task && !d.open) { setErr(null); setCid(task.client_id ?? ""); setNets(task.networks ?? []); setFormat(task.format ?? ""); d.showModal(); }
    if (!task && d.open) d.close();
  }, [task]);

  return (
    <dialog
      ref={ref} onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
      className="m-auto w-[min(92vw,32rem)] rounded-2xl border border-line bg-surface p-0 text-slate-800 backdrop:bg-black/50"
    >
      {task && (
        <form
          key={task.id} className="space-y-3 p-5"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setPending(true);
            const msg = await onSave(task, {
              title: String(f.get("title") ?? ""), client_id: String(f.get("client_id") ?? "") || null,
              status: String(f.get("status")) as TaskStatus, due_date: String(f.get("due_date") ?? "") || null,
              notes: String(f.get("notes") ?? "") || null,
              format: normalizeFormat(format, allowsMultiFormat(nets)), theme: String(f.get("theme") ?? "") || null, networks: nets,
              started_at: whenOf(f, "start"), finished_at: whenOf(f, "end"),
              client_reply: String(f.get("client_reply") ?? "") || null,
            });
            setPending(false);
            if (msg) setErr(msg); else ref.current?.close();
          }}
        >
          <h2 className="text-lg font-bold text-navy">Editar cartão</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            {task.created_by && <span className="inline-flex items-center gap-1">Criado por <Author name={names[task.created_by] ?? "Usuário"} /> em {fmtDiaMes(task.created_at.slice(0, 10))}</span>}
            {task.completed_by && <span className="inline-flex items-center gap-1 text-green-700">Concluído por <Author name={names[task.completed_by] ?? "Usuário"} /></span>}
          </div>
          {err && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">{err}</div>}
          <div><label className="label">Título</label><input name="title" required defaultValue={task.title} className="input" /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">Cliente</label>
              <select name="client_id" value={cid} onChange={(e) => { setCid(e.target.value); setNets([]); }} className="input"><option value="">Sem cliente</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label className="label">Coluna</label>
              <select name="status" defaultValue={task.status} className="input">{TASK_COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
          </div>
          <div className="max-w-48"><label className="label">Prazo</label><DateInput name="due_date" defaultValue={task.due_date} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">Formato</label>
              <FormatPicker formats={formats} value={format} onChange={setFormat} multi={allowsMultiFormat(nets)} />
              {allowsMultiFormat(nets) && <p className="mt-1 text-xs text-slate-500">No Instagram dá para marcar mais de um (ex.: Feed e Stories).</p>}</div>
            <div><label className="label">Tema</label>
              <select name="theme" defaultValue={task.theme ?? ""} className="input"><option value="">—</option>{themes.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
          </div>
          <div>
            <div className="label">Redes</div>
            {(accountsByClient[cid] ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">{cid ? "Este cliente não tem redes cadastradas (veja Cadastros)." : "Escolha o cliente para ver as redes."}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {(accountsByClient[cid] ?? []).map((n) => (
                  <label key={n} className="flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-sm">
                    <input type="checkbox" checked={nets.includes(n)} onChange={() => setNets((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]))} className="h-4 w-4" /> {n}
                  </label>
                ))}
              </div>
            )}
            <p className="mt-1 text-xs text-slate-500">Ao concluir, o post nasce com estas redes. Cliente com uma rede só usa ela automaticamente.</p>
          </div>
          <div className="space-y-1.5 rounded-lg border border-dashed border-line p-2">
            <CollectedAt prefix="start" label="Início" defaultDate={task.started_at ? spParts(task.started_at).date : ""} defaultTime={task.started_at ? spParts(task.started_at).time : ""} />
            <CollectedAt prefix="end" label="Fim" defaultDate={task.finished_at ? spParts(task.finished_at).date : ""} defaultTime={task.finished_at ? spParts(task.finished_at).time : ""} />
            <p className="text-xs text-slate-500">Preenchidos sozinhos ao mover para Em andamento (início) e Em revisão (fim). Dá para ajustar aqui.</p>
          </div>
          <div><label className="label">Anotações</label><textarea name="notes" rows={4} defaultValue={task.notes ?? ""} className="input" placeholder="Briefing, referências, links…" /></div>
          <div><label className="label">Resposta do cliente</label><textarea name="client_reply" rows={3} defaultValue={task.client_reply ?? ""} className="input" placeholder="Cole aqui o que o cliente respondeu à solicitação" /></div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button" className="btn btn-danger" disabled={pending}
              onClick={async () => { if (!window.confirm("Excluir este cartão?")) return; setPending(true); const msg = await onDelete(task); setPending(false); if (msg) setErr(msg); else ref.current?.close(); }}
            >Excluir</button>
            <div className="flex gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => ref.current?.close()}>Cancelar</button>
              <button className="btn btn-accent" disabled={pending}>{pending ? "Salvando…" : "Salvar"}</button>
            </div>
          </div>
        </form>
      )}
    </dialog>
  );
}
