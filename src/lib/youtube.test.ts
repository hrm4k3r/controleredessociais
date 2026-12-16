import { afterEach, describe, expect, it, vi } from "vitest";
import { collectYoutube } from "./youtube";

const win = { start: "2026-12-07", end: "2026-12-13" } as never;
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

function mockFetch(uniques: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    if (url.includes("/youtube/v3/channels")) return json({ items: [{ id: "c", statistics: { subscriberCount: "45" } }] });
    if (url.includes("dimensions=day")) return uniques();
    return json({ columnHeaders: [], rows: [[13, 0, 0, 0]] });
  }));
}
afterEach(() => vi.unstubAllGlobals());

describe("coleta do YouTube", () => {
  it("alcance = soma dos espectadores únicos por dia (consulta com dimensions=day)", async () => {
    mockFetch(() => json({ rows: [["2026-12-07", 3], ["2026-12-08", 4], ["2026-12-09", 0], ["2026-12-10", 2]] }));
    const r = await collectYoutube("t", win);
    expect(r.values).toMatchObject({ followers: 45, views: 13, interactions: 0, reach: 9 });
    expect(r.notes.join(" ")).toContain("soma dos espectadores únicos");
  });
  it("se a API recusar, deixa o alcance vazio e mostra o erro do Google no aviso", async () => {
    mockFetch(() => json({ error: { message: "The query is not supported.", code: 400 } }, 400));
    const r = await collectYoutube("t", win);
    expect(r.values.reach).toBeUndefined();
    expect(r.notes.join(" ")).toContain("The query is not supported.");
  });
});
