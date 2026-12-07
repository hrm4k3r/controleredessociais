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
    sb.from("accounts").select("id,client_id,network,meta_id").in("network", ["Instagram", "Facebook"]),
  ]);
  const pagesRes = metaConfigured() ? await listMetaPages() : null;
  const box = (text: string, warn = true) => <div className={`rounded-lg border px-3 py-2 text-sm font-medium ${warn ? "border-yellow-300 bg-yellow-50 text-yellow-800" : "border-red-200 bg-red-50 text-red-800"}`}>{text}</div>;
  const head = (
    <div>
      <Link href="/cadastros" className="text-sm text-accent underline">← Cadastros</Link>
      <h1 className="page-title">Ligar contas (Meta, Pinterest e YouTube)</h1>
      <p className="text-sm text-slate-600">Ligue cada conta do cliente ao Instagram/Página (Meta) ou conecte o Pinterest e o YouTube dela. Depois disso, o botão “Buscar das redes” preenche os números.</p>
    </div>
  );
  const pinOn = pinterestConfigured();
  const pin = one(sp.pin);
  const PIN_MSG: Record<string, string> = { negado: "Você recusou o acesso no Pinterest.", state: "A conexão expirou ou é inválida. Tente conectar de novo.", codigo: "O Pinterest não devolveu o código de acesso.", conta: "Conta do Pinterest não encontrada." };
  const pinBox = pin ? box(pin === "erro" ? `O Pinterest recusou a conexão: ${one(sp.detalhe) ?? "erro"}` : PIN_MSG[pin] ?? "Não foi possível conectar o Pinterest.", false) : null;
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
              <td className="td text-right"><a href={`/api/pinterest/conectar?conta=${r.id}`} className="btn btn-ghost !py-1 text-xs">{r.conn ? "Reconectar" : "Conectar"}</a></td>
            </tr>
          ))}
        </tbody></table>
    </section>
  ) : null;
  const ytOn = youtubeConfigured();
  const yt = one(sp.yt);
  const YT_MSG: Record<string, string> = { negado: "Você recusou o acesso no Google.", state: "A conexão expirou ou é inválida. Tente conectar de novo.", codigo: "O Google não devolveu o código de acesso.", conta: "Conta do YouTube não encontrada.", semrefresh: "O Google não concedeu o acesso permanente. Remova o app em myaccount.google.com/permissions e conecte de novo." };
  const ytBox = yt ? box(yt === "erro" ? `O Google recusou a conexão: ${one(sp.detalhe) ?? "erro"}` : YT_MSG[yt] ?? "Não foi possível conectar o YouTube.", false) : null;
  const ytRows = ytOn ? await (async () => {
    const { data: yts } = await sb.from("accounts").select("id,client_id").eq("network", "YouTube");
    const ids = (yts ?? []).map((p) => p.id as string);
    const { data: conns } = ids.length ? await createAdminClient().from("youtube_connections").select("account_id,channel_title").in("account_id", ids) : { data: [] };
    const by = new Map((conns ?? []).map((c) => [c.account_id as string, c]));
    return (yts ?? []).map((p) => ({ id: p.id as string, name: (clients ?? []).find((c) => c.id === p.client_id)?.name as string | undefined, conn: by.get(p.id as string) })).filter((r) => r.name).sort((a, b) => a.name!.localeCompare(b.name!));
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
              <td className="td">{r.conn ? <span className="text-green-700">✔ conectado{r.conn.channel_title ? ` (${r.conn.channel_title})` : ""}</span> : <span className="text-slate-500">não conectado</span>}</td>
              <td className="td text-right"><a href={`/api/youtube/conectar?conta=${r.id}`} className="btn btn-ghost !py-1 text-xs">{r.conn ? "Reconectar" : "Conectar"}</a></td>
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

  return (
    <div className="space-y-5">
      {head}
      <Flash ok={okParam(sp)} />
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
              const opts = a.network === "Facebook" ? fbOpts : igOpts;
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
