import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireModule } from "@/lib/access";
import { socialClientFilter } from "@/lib/social-clients";
import { fmtData, weekEnd } from "@/lib/dates";
import { one, resultWeekParam } from "@/lib/params";
import { WeekBar } from "@/components/ui";
import SubmitButton from "@/components/SubmitButton";
import { insightsOf, variation, type GaData, type GaItem } from "@/lib/ga-data";
import { gaConfigured } from "@/lib/ga";
import { buscarAnalytics } from "./actions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ERR: Record<string, string> = { periodo: "Período inválido.", semconexao: "Conecte o Google Analytics em Cadastros → Ligar contas.", token: "O Google recusou o acesso", semcliente: "Nenhum cliente com propriedade do Google Analytics ligada (Cadastros → Ligar contas)." };
const n0 = (v: number) => Math.round(v).toLocaleString("pt-BR");
const dur = (s: number) => `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, "0")}s`;
const pc = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

function Kpi({ label, value, cur, prev, invert }: { label: string; value: string; cur: number; prev?: number | null; invert?: boolean }) {
  const v = variation(cur, prev);
  const good = v == null ? null : invert ? v <= 0 : v >= 0;
  return (
    <div className="card !p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="text-2xl font-bold text-navy">{value}</div>
      <div className={`text-xs font-semibold ${v == null ? "text-slate-400" : good ? "text-green-700" : "text-red-700"}`}>{v == null ? "sem semana anterior" : `${v > 0 ? "▲" : v < 0 ? "▼" : "="} ${Math.abs(v).toLocaleString("pt-BR")}% vs. semana anterior`}</div>
    </div>
  );
}

function Bars({ title, rows, total, extra }: { title: string; rows: GaItem[]; total: number; extra?: (r: GaItem) => string }) {
  if (!rows.length) return null;
  return (
    <section className="card space-y-2">
      <h3 className="text-sm font-semibold text-navy">{title}</h3>
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.name} className="text-xs">
            <div className="flex justify-between gap-2"><span className="min-w-0 truncate" title={r.name}>{r.name || "(não definido)"}</span><span className="shrink-0 tabular-nums text-slate-600">{n0(r.sessions)} visitas · {total > 0 ? Math.round((r.sessions / total) * 100) : 0}%{extra ? ` · ${extra(r)}` : ""}</span></div>
            <div className="h-1.5 rounded bg-slate-100"><div className="h-1.5 rounded bg-accent" style={{ width: `${total > 0 ? Math.max(2, Math.round((r.sessions / total) * 100)) : 0}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Columns({ title, items }: { title: string; items: { label: string; value: number; sub?: string }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <section className="card space-y-2">
      <h3 className="text-sm font-semibold text-navy">{title}</h3>
      <div className="flex h-28 items-end gap-0.5">
        {items.map((i) => <div key={i.label} className="flex h-full flex-1 flex-col items-center justify-end" title={`${i.label}: ${n0(i.value)} visitas`}><div className="w-full rounded-t bg-accent" style={{ height: `${Math.max(i.value ? 4 : 0, Math.round((i.value / max) * 100))}%` }} /></div>)}
      </div>
      <div className="flex gap-0.5 text-[10px] text-slate-500">{items.map((i) => <div key={i.label} className="flex-1 text-center">{i.sub ?? i.label}</div>)}</div>
    </section>
  );
}

/** Site (Google Analytics): retrato semanal de cada cliente, com comparação e leituras para decidir mudanças. */
export default async function Analytics({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const week = resultWeekParam(sp);
  const sb = await createClient();
  const access = await requireModule(sb, "social");
  const onlySocial = await socialClientFilter(sb);
  const { data: clients } = await onlySocial(sb.from("clients").select("id,name,sort").eq("active", true)).order("sort");
  const admin = createAdminClient();
  const orgId = access.orgId ?? "";
  const { data: props } = await admin.from("ga_properties").select("client_id,property_id").eq("organization_id", orgId);
  const linked = new Set((props ?? []).map((p) => p.client_id as string));
  const list = (clients ?? []).filter((c) => linked.has(c.id as string));
  const selected = list.find((c) => c.id === one(sp.cliente)) ?? list[0];
  const { data: snap } = selected ? await admin.from("ga_snapshots").select("data,collected_at").eq("client_id", selected.id).eq("period_start", week).maybeSingle() : { data: null };
  const d = (snap?.data ?? null) as GaData | null;
  const erro = one(sp.erro);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Site (Google Analytics)</h1>
        <p className="text-sm text-slate-600">Visitas ao site de cada cliente na semana de {fmtData(week)} a {fmtData(weekEnd(week))}, comparadas com a semana anterior. Os números ficam guardados: abra uma semana e clique em Buscar.</p>
      </div>
      {one(sp.ok) != null && <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm font-medium text-green-800">Coleta concluída: {one(sp.ok)} cliente(s) atualizado(s).</div>}
      {one(sp.aviso) && <div className="rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-sm font-medium text-yellow-800">Aviso: {one(sp.aviso)}</div>}
      {erro && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">{ERR[erro] ?? "Não foi possível buscar."}{erro === "token" && one(sp.detalhe) ? `: ${one(sp.detalhe)}` : ""}</div>}
      {!gaConfigured() && <div className="card text-sm text-slate-600">Configure GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET na Vercel e conecte o Google Analytics em Cadastros → Ligar contas.</div>}
      {gaConfigured() && list.length === 0 && <div className="card text-sm text-slate-600">Nenhum cliente com propriedade do Google Analytics ligada. Conecte e escolha a propriedade de cada cliente em <Link href="/meta" className="text-accent underline">Cadastros → Ligar contas</Link>.</div>}

      {list.length > 0 && (
        <>
          <WeekBar path="/analytics" week={week} extra={{ cliente: selected?.id as string | undefined }} />
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {list.map((c) => <Link key={c.id as string} href={`/analytics?semana=${week}&cliente=${c.id}`} className={`rounded-lg border px-3 py-1.5 ${c.id === selected?.id ? "border-accent bg-accent/10 font-semibold" : "border-line"}`}>{c.name as string}</Link>)}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <form action={buscarAnalytics} className="flex items-center gap-2"><input type="hidden" name="week" value={week} /><input type="hidden" name="client_id" value={selected?.id as string} /><SubmitButton className="btn btn-accent" pendingText="Buscando…">⬇ Buscar {selected?.name as string}</SubmitButton></form>
            <form action={buscarAnalytics} className="flex items-center gap-2"><input type="hidden" name="week" value={week} /><SubmitButton className="btn btn-ghost" pendingText="Buscando…">Buscar todos os clientes</SubmitButton></form>
            {snap?.collected_at && <span className="text-xs text-slate-500">Coletado em {new Date(snap.collected_at as string).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>}
          </div>

          {!d?.totals ? (
            <div className="card text-sm text-slate-600">Ainda não há coleta desta semana para {selected?.name as string}. Clique em Buscar (dias da semana ainda em andamento aparecem parciais).</div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Kpi label="Usuários ativos" value={n0(d.totals.activeUsers)} cur={d.totals.activeUsers} prev={d.prev?.activeUsers} />
                <Kpi label="Novos usuários" value={n0(d.totals.newUsers)} cur={d.totals.newUsers} prev={d.prev?.newUsers} />
                <Kpi label="Sessões (visitas)" value={n0(d.totals.sessions)} cur={d.totals.sessions} prev={d.prev?.sessions} />
                <Kpi label="Páginas vistas" value={n0(d.totals.screenPageViews)} cur={d.totals.screenPageViews} prev={d.prev?.screenPageViews} />
                <Kpi label="Sessões engajadas" value={n0(d.totals.engagedSessions)} cur={d.totals.engagedSessions} prev={d.prev?.engagedSessions} />
                <Kpi label="Taxa de engajamento" value={pc(d.totals.engagementRate)} cur={d.totals.engagementRate} prev={d.prev?.engagementRate} />
                <Kpi label="Tempo médio por sessão" value={dur(d.totals.averageSessionDuration)} cur={d.totals.averageSessionDuration} prev={d.prev?.averageSessionDuration} />
                <Kpi label="Taxa de rejeição" value={pc(d.totals.bounceRate)} cur={d.totals.bounceRate} prev={d.prev?.bounceRate} invert />
                <Kpi label="Eventos" value={n0(d.totals.eventCount)} cur={d.totals.eventCount} prev={d.prev?.eventCount} />
                {d.keyEvents != null && <div className="card !p-3"><div className="text-xs text-slate-500">Eventos-chave (conversões)</div><div className="text-2xl font-bold text-navy">{n0(d.keyEvents)}</div></div>}
              </div>

              <section className="card space-y-1">
                <h2 className="text-sm font-semibold text-navy">O que os números indicam</h2>
                <ul className="list-disc pl-5 text-sm">{insightsOf(d).map((t) => <li key={t}>{t}</li>)}</ul>
              </section>

              <div className="grid gap-4 lg:grid-cols-2">
                <Columns title="Visitas por dia" items={d.daily.map((x) => ({ label: `${x.date.slice(6, 8)}/${x.date.slice(4, 6)}`, value: x.sessions, sub: x.date.slice(6, 8) }))} />
                <Columns title="Visitas por hora do dia (horário do Google Analytics)" items={Array.from({ length: 24 }, (_, h) => ({ label: `${String(h).padStart(2, "0")}h`, value: d.hourly.find((x) => x.hour === h)?.sessions ?? 0, sub: h % 3 === 0 ? String(h) : "" }))} />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Bars title="Aparelhos" rows={d.devices} total={d.totals.sessions} extra={(r) => `eng. ${pc(r.engagementRate ?? 0)}`} />
                <Bars title="Canais de origem" rows={d.channels} total={d.totals.sessions} extra={(r) => `eng. ${pc(r.engagementRate ?? 0)}`} />
                <Bars title="Origem / mídia" rows={d.sources} total={d.totals.sessions} />
                <Bars title="Página de entrada" rows={d.landing} total={d.totals.sessions} extra={(r) => `eng. ${pc(r.engagementRate ?? 0)}`} />
                <Bars title="Novos x recorrentes" rows={d.userType} total={d.totals.sessions} />
                <Bars title="Países" rows={d.countries} total={d.totals.sessions} />
                <Bars title="Cidades" rows={d.cities} total={d.totals.sessions} />
                <Bars title="Sistemas operacionais" rows={d.os} total={d.totals.sessions} />
                <Bars title="Navegadores" rows={d.browsers} total={d.totals.sessions} />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <section className="card space-y-2">
                  <h3 className="text-sm font-semibold text-navy">Páginas mais vistas</h3>
                  <table className="w-full text-xs"><thead><tr><th className="th">Página</th><th className="th text-right">Vistas</th><th className="th text-right">Usuários</th><th className="th text-right">Tempo médio</th></tr></thead>
                    <tbody>{d.pages.map((p) => <tr key={p.name}><td className="td max-w-[16rem] truncate" title={p.name}>{p.name}</td><td className="td text-right tabular-nums">{n0(p.views)}</td><td className="td text-right tabular-nums">{n0(p.users)}</td><td className="td text-right tabular-nums">{dur(p.avgSeconds)}</td></tr>)}</tbody></table>
                </section>
                <section className="card space-y-2">
                  <h3 className="text-sm font-semibold text-navy">Eventos</h3>
                  <table className="w-full text-xs"><thead><tr><th className="th">Evento</th><th className="th text-right">Ocorrências</th><th className="th text-right">Usuários</th></tr></thead>
                    <tbody>{d.events.map((e) => <tr key={e.name}><td className="td">{e.name}</td><td className="td text-right tabular-nums">{n0(e.count)}</td><td className="td text-right tabular-nums">{n0(e.users)}</td></tr>)}</tbody></table>
                </section>
              </div>
              <p className="text-xs text-slate-500">Semana anterior para comparação: {fmtData(d.prevPeriod.start)} a {fmtData(d.prevPeriod.end)}. Os valores seguem o fuso configurado na propriedade do Google Analytics.</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
