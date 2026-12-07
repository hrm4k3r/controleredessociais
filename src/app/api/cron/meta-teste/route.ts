import { NextResponse } from "next/server";
import { graph, metaConfigured, metricValue } from "@/lib/meta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Page = { id: string; name: string; access_token?: string };
type Insight = { name: string; values?: { value: unknown }[]; total_value?: { value: unknown } };

const IG_METRICS = ["reach", "views", "total_interactions", "accounts_engaged", "profile_links_taps"];
const FB_METRICS = ["page_media_view", "page_total_media_view_unique", "page_post_engagements", "page_views_total", "page_follows"];

/**
 * Teste da integração com a Meta (somente leitura): lista as Páginas e contas do Instagram que o token enxerga
 * e tenta ler, de cada uma, os números dos últimos 30 dias, métrica por métrica (para sabermos quais funcionam).
 * Exige Authorization: Bearer CRON_SECRET. Não devolve o token.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Não autorizado", { status: 401 });
  if (!metaConfigured()) return NextResponse.json({ erro: "META_ACCESS_TOKEN não configurado" }, { status: 500 });

  const until = Math.floor(Date.now() / 1000), since = until - 30 * 86400;
  let pagesRes = await graph<{ data: Page[] }>("me/accounts", { fields: "id,name,access_token", limit: 100 });
  if (!pagesRes.ok || !pagesRes.data.data?.length) {
    const alt = await graph<{ data: Page[] }>("me/assigned_pages", { fields: "id,name", limit: 100 });
    if (alt.ok && alt.data.data?.length) pagesRes = alt;
  }
  if (!pagesRes.ok) return NextResponse.json({ erro: "Não consegui listar as Páginas", detalhe: pagesRes.error });

  const out = [];
  for (const p of pagesRes.data.data ?? []) {
    const fb: Record<string, unknown> = {};
    const info = await graph<Record<string, unknown>>(p.id, { fields: "followers_count,fan_count,instagram_business_account{id,username,followers_count,media_count}" });
    for (const m of FB_METRICS) {
      const r = await graph<{ data: Insight[] }>(`${p.id}/insights`, { metric: m, period: "day", since, until }, p.access_token);
      fb[m] = r.ok ? (r.data.data?.[0] ? metricValue(r.data.data[0]) : "sem dados") : r.error;
    }
    const igRaw = info.ok ? (info.data.instagram_business_account as { id: string; username?: string; followers_count?: number; media_count?: number } | undefined) : undefined;
    const ig: Record<string, unknown> = {};
    if (igRaw) {
      for (const m of IG_METRICS) {
        const r = await graph<{ data: Insight[] }>(`${igRaw.id}/insights`, { metric: m, metric_type: "total_value", period: "day", since, until });
        ig[m] = r.ok ? (r.data.data?.[0] ? metricValue(r.data.data[0]) : "sem dados") : r.error;
      }
    }
    out.push({
      pagina: p.name, id: p.id,
      facebook: info.ok ? { seguidores: info.data.followers_count ?? null, curtidas: info.data.fan_count ?? null, insights_30d: fb } : { erro: info.error },
      instagram: igRaw ? { usuario: igRaw.username, seguidores: igRaw.followers_count, posts: igRaw.media_count, insights_30d: ig } : "sem Instagram profissional ligado a esta Página (ou sem acesso)",
    });
  }
  return NextResponse.json({ paginas_visiveis: out.length, resultado: out });
}
