export type AudienceRow = { network: string; followersPct: number; posts: number };
type Res = { network: string; views?: number | null; followers_pct?: number | null };

/** % das visualizações vindas de seguidores por rede (Instagram/Facebook), ponderada pelas visualizações de cada post (média simples se faltar a visualização). */
export function audienceOf(results: Res[]): AudienceRow[] {
  const out: AudienceRow[] = [];
  for (const network of ["Instagram", "Facebook"]) {
    const g = results.filter((r) => r.network === network && r.followers_pct != null);
    if (!g.length) continue;
    const total = g.reduce((s, r) => s + (r.views ?? 0), 0);
    const pct = total > 0 ? g.reduce((s, r) => s + (r.followers_pct as number) * (r.views ?? 0), 0) / total : g.reduce((s, r) => s + (r.followers_pct as number), 0) / g.length;
    out.push({ network, followersPct: Math.round(pct * 10) / 10, posts: g.length });
  }
  return out;
}

/** "86,7%" (uma casa só quando precisa); nãoSeguidores = 100 − seguidores. */
export const fmtAudPct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
export const nonFollowers = (n: number) => Math.round((100 - n) * 10) / 10;
