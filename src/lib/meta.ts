import "server-only";

/** Cliente mínimo da Graph API da Meta (somente leitura). O token nunca sai daqui nem aparece em respostas. */
const BASE = () => `https://graph.facebook.com${process.env.META_GRAPH_VERSION ? `/${process.env.META_GRAPH_VERSION}` : ""}`;
export const metaConfigured = () => !!process.env.META_ACCESS_TOKEN;

export type GraphResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

export async function graph<T = Record<string, unknown>>(path: string, params: Record<string, string | number> = {}, token = process.env.META_ACCESS_TOKEN): Promise<GraphResult<T>> {
  if (!token) return { ok: false, error: "META_ACCESS_TOKEN não configurado" };
  const url = new URL(`${BASE()}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number; error_subcode?: number }; } & T;
    if (!res.ok || body.error) return { ok: false, error: `${body.error?.message ?? `HTTP ${res.status}`}${body.error?.code ? ` (código ${body.error.code})` : ""}` };
    return { ok: true, data: body as T };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "falha de rede" };
  }
}

/** Soma/lê o valor de uma métrica de Insights, aceitando série diária (values) ou total (total_value). */
export function metricValue(item: { values?: { value: unknown }[]; total_value?: { value: unknown } }): number | null {
  if (item.total_value && typeof item.total_value.value === "number") return item.total_value.value;
  if (item.values?.length) return item.values.reduce((s, v) => s + (typeof v.value === "number" ? v.value : 0), 0);
  return null;
}
