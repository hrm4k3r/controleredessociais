import Link from "next/link";
import SubmitButton from "@/components/SubmitButton";
import { Flash } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/access";
import { socialClientFilter } from "@/lib/social-clients";
import { ok as okParam, one } from "@/lib/params";
import { metaConfigured } from "@/lib/meta";
import { listMetaPages } from "@/lib/meta-collect";
import { createAdminClient } from "@/lib/supabase/admin";
import { pinterestConfigured } from "@/lib/pinterest";
import { youtubeConfigured } from "@/lib/youtube";
import { desconectarConta } from "./actions";
import { gmnConfigured, gmnToken, listGmnLocations } from "@/lib/gmn";
import { gaConfigured, gaToken, listGaProperties } from "@/lib/ga";
import { desconectarGa, saveGaLinks } from "../analytics/actions";
import { saveMetaLinks } from "./actions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export default async function LigarMeta({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const sb = await createClient();
  await requireModule(sb, "social");
  const onlySocial = await socialClientFilter(sb);
  const [{ data: clients }, accRes] = await Promise.all([
    onlySocial(sb.from("clients").select("id,name,sort").eq("active", true)).order("sort"),
    sb.from("accounts").select("id,client_id,network,meta_id").in("network", ["Instagram", "Facebook", "Google Meu Negócio"]),
  ]);
  const pagesRes = metaConfigured() ? await listMetaPages() : null;
  const box = (text: string, warn = true) => <div className={`rounded-lg border px-3 py-2 text-sm font-medium ${warn ? "border-yellow-300 bg-yellow-50 text-yellow-800" : "border-red-200 bg-red-50 text-red-800"}`}>{text}</div>;
  const head = (
    <div>
      <Link href="/cadastros" className="text-sm text-accent underline">← Cadastros</Link>
      <h1 className="page-title">Ligar contas (Meta, Pinterest, YouTube, Google Meu Negócio e Analytics)</h1>
      <p className="text-sm text-slate-600">Ligue cada conta do cliente ao Instagram/Página (Meta) ou conecte o Pinterest e o YouTube dela. Depois disso, o botão “Buscar das redes” preenche os números.</p>
    </div>
  );
  const pinOn = pinterestConfigured();
  const pin = one(sp.pin);
  const PIN_MSG: Record<string, string> = { negado: "Você recusou o acesso no Pinterest.", state: "A conexão expirou ou é inválida. Tente conectar de novo.", codigo: "O Pinterest não devolveu o código de acesso.", conta: "Conta do Pinterest não encontrada." };
  const pinBox = pin === "duplicado" ? box(`Conexão NÃO salva: a conta @${one(sp.canal) ?? ""} já está ligada ao cliente ${one(sp.outro) ?? "outro"}. Entre no Pinterest do cliente certo antes de conectar.`, false) : pin ? box(pin === "erro" ? `O Pinterest recusou a conexão: ${one(sp.detalhe) ?? "erro"}` : PIN_MSG[pin] ?? "Não foi possível conectar o Pinterest.", false) : null;
  const pinRows = pinOn ? await (async () => {
    const { data: pins } = await sb.from("accounts").select("id,client_id").eq("network", "Pinterest");
    const ids = (pins ?? []).map((p) => p.id as string);
    const { data: conns } = ids.length ? await createAdminClient().from("pinterest_connections").select("account_id,username,expires_at").in("account_id", ids) : { data: [] };
    const by = new Map((conns ?? []).map((c) => [c.account_id as string, c]));
    return (pins ?? []).map((p) => ({ id: p.id as string, name: (clients ?? []).find((c) => c.id === p.client_id)?.name as string | undefined, conn: by.get(p.id as string) })).filter((r) => r.name).sort((a, b) => a.name!.localeCompare(b.name!));
  })() : [];
  const pinSection = pinOn ? (
    <section className="card space-y-3">
      <h2 className="font-bold text-navy">Pinterest</h2>
      <p className="text-xs text-slate-500">Cada conta do Pinterest é conectada pelo login dela: antes de clicar em Conectar, entre no Pinterest do cliente neste navegador.</p>
      <table className="w-full"><thead><tr><th className="th">Cliente</th><th className="th">Situação</th><th className="th" /></tr></thead>
        <tbody>
          {pinRows.length === 0 && <tr><td className="td text-slate-500" colSpan={3}>Nenhum cliente com Pinterest cadastrado.</td></tr>}
          {pinRows.map((r) => (
            <tr key={r.id}>
              <td className="td font-medium">{r.name}</td>
              <td className="td">{r.conn ? <span className="text-green-700">✔ conectado{r.conn.username ? ` (@${r.conn.username})` : ""}</span> : <span className="text-slate-500">não conectado</span>}</td>
              <td className="td text-right"><div className="flex justify-end gap-2"><a href={`/api/pinterest/conectar?conta=${r.id}`} className="btn btn-ghost !py-1 text-xs">{r.conn ? "Reconectar" : "Conectar"}</a>{r.conn && <form action={desconectarConta}><input type="hidden" name="account" value={r.id} /><input type="hidden" name="kind" value="pinterest" /><button className="btn btn-ghost !py-1 text-xs">Desconectar</button></form>}</div></td>
            </tr>
          ))}
        </tbody></table>
    </section>
  ) : null;
  const ytOn = youtubeConfigured();
  const yt = one(sp.yt);
  const YT_MSG: Record<string, string> = { negado: "Você recusou o acesso no Google.", state: "A conexão expirou ou é inválida. Tente conectar de novo.", codigo: "O Google não devolveu o código de acesso.", conta: "Conta do YouTube não encontrada.", semcanal: "O Google não encontrou um canal do YouTube nesse login. Escolha o canal do cliente na lista.", semrefresh: "O Google não concedeu o acesso permanente. Remova o app em myaccount.google.com/permissions e conecte de novo." };
  const dupMsg = (nome: string) => `Conexão NÃO salva: o canal "${one(sp.canal) ?? ""}" já está ligado ao cliente ${one(sp.outro) ?? "outro"}. Você entrou com um login que não administra o canal de ${nome}. Peça o acesso de gerente e conecte de novo, escolhendo o canal certo.`;
  const ytBox = yt === "duplicado" ? box(dupMsg("este cliente"), false) : yt ? box(yt === "erro" ? `O Google recusou a conexão: ${one(sp.detalhe) ?? "erro"}` : YT_MSG[yt] ?? "Não foi possível conectar o YouTube.", false) : null;
  const ytRows = ytOn ? await (async () => {
    const { data: yts } = await sb.from("accounts").select("id,client_id").eq("network", "YouTube");
    const ids = (yts ?? []).map((p) => p.id as string);
    const { data: conns } = ids.length ? await createAdminClient().from("youtube_connections").select("account_id,channel_id,channel_title").in("account_id", ids) : { data: [] };
    const by = new Map((conns ?? []).map((c) => [c.account_id as string, c]));
    const count = new Map<string, number>();
    for (const c of conns ?? []) if (c.channel_id) count.set(c.channel_id as string, (count.get(c.channel_id as string) ?? 0) + 1);
    return (yts ?? []).map((p) => ({ id: p.id as string, dup: (() => { const c = by.get(p.id as string); return !!c?.channel_id && (count.get(c.channel_id as string) ?? 0) > 1; })(), name: (clients ?? []).find((c) => c.id === p.client_id)?.name as string | undefined, conn: by.get(p.id as string) })).filter((r) => r.name).sort((a, b) => a.name!.localeCompare(b.name!));
  })() : [];
  const ytSection = ytOn ? (
    <section className="card space-y-3">
      <h2 className="font-bold text-navy">YouTube</h2>
      <p className="text-xs text-slate-500">Ao conectar, o Google pede para escolher a conta e o <b>canal</b> do cliente: entre com o login que administra o canal.</p>
      <table className="w-full"><thead><tr><th className="th">Cliente</th><th className="th">Situação</th><th className="th" /></tr></thead>
        <tbody>
          {ytRows.length === 0 && <tr><td className="td text-slate-500" colSpan={3}>Nenhum cliente com YouTube cadastrado.</td></tr>}
          {ytRows.map((r) => (
            <tr key={r.id}>
              <td className="td font-medium">{r.name}</td>
              <td className="td">{r.conn ? (r.dup ? <span className="font-semibold text-red-700">⚠ canal repetido ({r.conn.channel_title}): é o mesmo de outro cliente. Desconecte</span> : <span className="text-green-700">✔ conectado{r.conn.channel_title ? ` (${r.conn.channel_title})` : ""}</span>) : <span className="text-slate-500">não conectado</span>}</td>
              <td className="td text-right"><div className="flex justify-end gap-2"><a href={`/api/youtube/conectar?conta=${r.id}`} className="btn btn-ghost !py-1 text-xs">{r.conn ? "Reconectar" : "Conectar"}</a>{r.conn && <form action={desconectarConta}><input type="hidden" name="account" value={r.id} /><input type="hidden" name="kind" value="youtube" /><button className="btn btn-ghost !py-1 text-xs">Desconectar</button></form>}</div></td>
            </tr>
          ))}
        </tbody></table>
    </section>
  ) : null;
  if (!metaConfigured()) return <div className="space-y-5">{head}<Flash ok={okParam(sp)} />{pinBox}{pinSection}{ytBox}{ytSection}{box("Meta: configure META_ACCESS_TOKEN na Vercel (token de usuário do sistema) e faça o redeploy.")}</div>;
  if (accRes.error) return <div className="space-y-5">{head}{box(accRes.error.message.includes("meta_id") ? "Rode no Supabase a migração 20261208000004_contas_meta.sql." : accRes.error.message, false)}</div>;
  if (pagesRes && !pagesRes.ok) return <div className="space-y-5">{head}{box(`A Meta recusou a consulta: ${pagesRes.error}`, false)}</div>;
  const pages = pagesRes && pagesRes.ok ? pagesRes.pages : [];
  const fbOpts = pages.map((p) => ({ id: p.id, label: p.name }));
  const igOpts = pages.filter((p) => p.instagram_business_account).map((p) => ({ id: p.instagram_business_account!.id, label: `@${p.instagram_business_account!.username ?? p.instagram_business_account!.id} (${p.name})` }));
  const rows = (accRes.data ?? []).map((a) => ({ ...a, name: (clients ?? []).find((c) => c.id === a.client_id)?.name as string | undefined })).filter((a) => a.name)
    .sort((a, b) => a.name!.localeCompare(b.name!) || a.network.localeCompare(b.network));

  const gmnOn = gmnConfigured();
  const gmn = one(sp.gmn);
  const GMN_MSG: Record<string, string> = { negado: "Você recusou o acesso no Google.", state: "A conexão expirou ou é inválida. Tente conectar de novo.", codigo: "O Google não devolveu o código de acesso.", semrefresh: "O Google não concedeu o acesso permanente. Remova o app em myaccount.google.com/permissions e conecte de novo." };
  const gmnBox = gmn ? box(gmn === "erro" ? `O Google recusou a conexão: ${one(sp.detalhe) ?? "erro"}` : GMN_MSG[gmn] ?? "Não foi possível conectar o Google Meu Negócio.", false) : null;
  const gmnState = gmnOn ? await (async () => {
    const { data: conn } = await createAdminClient().from("gmn_connections").select("organization_id,access_token,refresh_token,expires_at").limit(1).maybeSingle();
    if (!conn) return { connected: false as const };
    const tk = await gmnToken(createAdminClient(), conn as { organization_id: string; access_token: string; refresh_token: string; expires_at: string | null });
    if (!tk.ok) return { connected: true as const, error: tk.error, locations: [] as { id: string; title: string; account: string }[] };
    const l = await listGmnLocations(tk.token);
    return l.ok ? { connected: true as const, locations: l.locations } : { connected: true as const, error: l.error, locations: [] as { id: string; title: string; account: string }[] };
  })() : null;
  const gmnOpts = (gmnState?.connected ? gmnState.locations : []).map((l) => ({ id: l.id, label: l.title }));
  const gmnSection = gmnOn ? (
    <section className="card space-y-3">
      <h2 className="font-bold text-navy">Google Meu Negócio</h2>
      <p className="text-xs text-slate-500">Uma conexão só, com o login do Google que administra os perfis dos clientes (você precisa ser Gerente de cada perfil). Depois, escolha o local de cada cliente na tabela abaixo. Só números mensais. Depende da liberação da API pelo Google.</p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {gmnState?.connected ? <span className="text-green-700">✔ login do Google conectado{gmnState.locations.length ? ` (${gmnState.locations.length} local(is) visível(is))` : ""}</span> : <span className="text-slate-500">não conectado</span>}
        <a href="/api/gmn/conectar" className="btn btn-ghost !py-1 text-xs">{gmnState?.connected ? "Reconectar" : "Conectar"}</a>
        {gmnState?.connected && <form action={desconectarConta}><input type="hidden" name="kind" value="gmn" /><button className="btn btn-ghost !py-1 text-xs">Desconectar</button></form>}
      </div>
      {gmnState?.connected && "error" in gmnState && gmnState.error && box(`Não consegui listar os locais: ${gmnState.error}`, false)}
    </section>
  ) : null;

  const gaOn = gaConfigured();
  const gaP = one(sp.ga);
  const GA_MSG: Record<string, string> = { negado: "Você recusou o acesso no Google.", state: "A conexão expirou ou é inválida. Tente conectar de novo.", codigo: "O Google não devolveu o código de acesso.", semrefresh: "O Google não concedeu o acesso permanente. Remova o app em myaccount.google.com/permissions e conecte de novo." };
  const gaBox = gaP ? box(gaP === "erro" ? `O Google recusou a conexão: ${one(sp.detalhe) ?? "erro"}` : GA_MSG[gaP] ?? "Não foi possível conectar o Google Analytics.", false) : null;
  const gaData = gaOn ? await (async () => {
    const admin = createAdminClient();
    const { data: conn } = await admin.from("ga_connections").select("organization_id,access_token,refresh_token,expires_at").limit(1).maybeSingle();
    const { data: linked } = await admin.from("ga_properties").select("client_id,property_id");
    const cur = new Map((linked ?? []).map((l) => [l.client_id as string, l.property_id as string]));
    if (!conn) return { connected: false as const, cur, props: [] as { id: string; name: string; account: string }[], error: undefined as string | undefined };
    const tk = await gaToken(admin, conn as { organization_id: string; access_token: string; refresh_token: string; expires_at: string | null });
    if (!tk.ok) return { connected: true as const, cur, props: [], error: tk.error };
    const l = await listGaProperties(tk.token);
    return l.ok ? { connected: true as const, cur, props: l.properties, error: undefined } : { connected: true as const, cur, props: [], error: l.error };
  })() : null;
  const gaSection = gaOn && gaData ? (
    <section className="card space-y-3">
      <h2 className="font-bold text-navy">Google Analytics (site)</h2>
      <p className="text-xs text-slate-500">Uma conexão só, com o login do Google que tem acesso às propriedades GA4 dos clientes (papel de Leitor ou superior). Depois, escolha a propriedade de cada cliente. Os números aparecem em Desempenho → Site (Analytics).</p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {gaData.connected ? <span className="text-green-700">✔ login do Google conectado{gaData.props.length ? ` (${gaData.props.length} propriedade(s) visível(is))` : ""}</span> : <span className="text-slate-500">não conectado</span>}
        <a href="/api/ga/conectar" className="btn btn-ghost !py-1 text-xs">{gaData.connected ? "Reconectar" : "Conectar"}</a>
        {gaData.connected && <form action={desconectarGa}><button className="btn btn-ghost !py-1 text-xs">Desconectar</button></form>}
      </div>
      {gaData.error && box(`Não consegui listar as propriedades: ${gaData.error}`, false)}
      {one(sp.gadup) && box(`Nada foi salvo: a mesma propriedade foi escolhida para ${one(sp.gadup)}. Cada cliente precisa da sua.`, false)}
      {gaData.connected && (
        <form action={saveGaLinks} className="space-y-2">
          <table className="w-full"><thead><tr><th className="th">Cliente</th><th className="th">Propriedade GA4</th></tr></thead>
            <tbody>
              {(clients ?? []).map((c) => {
                const cur = gaData.cur.get(c.id as string) ?? "";
                const guess = cur || gaData.props.find((p) => norm(p.name).includes(norm(c.name as string)) || norm(c.name as string).includes(norm(p.name)))?.id || "";
                return (
                  <tr key={c.id as string}>
                    <td className="td font-medium">{c.name as string}</td>
                    <td className="td">
                      <select name={`ga|${c.id}`} defaultValue={guess} className="input">
                        <option value="">— sem site / não ligar —</option>
                        {gaData.props.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.account})</option>)}
                        {cur && !gaData.props.some((p) => p.id === cur) && <option value={cur}>ID {cur} (fora da lista)</option>}
                      </select>
                      {!cur && guess && <span className="text-xs text-slate-500">sugerido pelo nome: confira e salve</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody></table>
          <SubmitButton className="btn btn-accent">Salvar propriedades</SubmitButton>
        </form>
      )}
    </section>
  ) : null;

  return (
    <div className="space-y-5">
      {head}
      <Flash ok={okParam(sp)} />
      {gaBox}
      {gaSection}
      {gmnBox}
      {gmnSection}
      {one(sp.metadup) && box(`Nada foi salvo: a mesma conta do ${one(sp.rede) ?? "Meta"} foi escolhida para ${one(sp.metadup)}. Cada cliente precisa da sua própria conta; ajuste e salve de novo.`, false)}
      {pinBox}
      {pinSection}
      {ytBox}
      {ytSection}
      <p className="text-xs text-slate-500">O token enxerga {pages.length} Página(s) e {igOpts.length} Instagram(s). Se uma conta de cliente não aparecer na lista, falta liberá-la ao usuário do sistema no Business Manager.</p>
      <form action={saveMetaLinks} className="card space-y-3 overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead><tr><th className="th">Cliente</th><th className="th">Rede</th><th className="th">Conta na Meta</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="td text-slate-500" colSpan={3}>Nenhum cliente com Instagram ou Facebook cadastrado.</td></tr>}
            {rows.map((a) => {
              const opts = a.network === "Facebook" ? fbOpts : a.network === "Instagram" ? igOpts : gmnOpts;
              const guess = a.meta_id ?? opts.find((o) => norm(o.label).includes(norm(a.name!)) || norm(a.name!).includes(norm(o.label.replace(/\(.*$/, ""))))?.id ?? "";
              return (
                <tr key={a.id as string}>
                  <td className="td font-medium">{a.name}</td>
                  <td className="td">{a.network}</td>
                  <td className="td">
                    <select name={`link|${a.id}`} defaultValue={guess} className="input">
                      <option value="">— não ligar —</option>
                      {opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      {a.meta_id && !opts.some((o) => o.id === a.meta_id) && <option value={a.meta_id}>ID {a.meta_id} (fora da lista do token)</option>}
                    </select>
                    {!a.meta_id && guess && <span className="text-xs text-slate-500">sugerido pelo nome: confira e salve</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <SubmitButton className="btn btn-accent">Salvar ligações</SubmitButton>
      </form>
    </div>
  );
}
