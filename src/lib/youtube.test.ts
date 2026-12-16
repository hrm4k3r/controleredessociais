import { afterEach, describe, expect, it, vi } from "vitest";
import { collectYoutube } from "./youtube";

const win = { start: "2026-12-07", end: "2026-12-13" } as never;
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe("coleta do YouTube", () => {
  it("traz inscritos, visualizações e interações; o alcance fica para lançar à mão (a API não tem espectadores únicos)", async () => {
    const f = vi.fn((url: string) => {
      if (url.includes("/youtube/v3/channels")) return json({ items: [{ id: "c", statistics: { subscriberCount: "45" } }] });
      return json({ columnHeaders: [], rows: [[13, 1, 0, 2]] });
    });
    vi.stubGlobal("fetch", f);
    const r = await collectYoutube("t", win);
    expect(r.values).toEqual({ followers: 45, views: 13, interactions: 3 });
    expect(r.notes.join(" ")).toContain("alcance");
    expect(f.mock.calls.some(([u]) => String(u).includes("uniques"))).toBe(false); // não faz mais a chamada que dava erro
  });
});
