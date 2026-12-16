import { describe, expect, it } from "vitest";
import { buildWeeklyIdeasPrompt } from "./weekly-ideas";
import type { Dataset } from "./types";

const ds: Dataset = {
  clients: [{ id: "c1", name: "Lavanderia Teste", is_internal: false, weekly_goal: 3, sort: 1 }],
  accounts: [{ id: "a1", client_id: "c1", network: "Instagram" }],
  posts: [
    { id: "p1", post_date: "2026-12-08", client_id: "c1", status: "Postado", format: "Reels", theme: "Dica", summary: "Como tirar mancha", link: null, notes: null },
    { id: "p2", post_date: "2026-12-16", client_id: "c1", status: "Planejado", format: "Carrossel", theme: "Promoção", summary: "Oferta de verão", link: null, notes: null },
  ],
  postNetworks: [{ post_id: "p1", network: "Instagram" }],
  results: [{ post_id: "p1", network: "Instagram", views: 1000, reach: 800, likes: 50, comments: 5, shares: 10, saves: 20, clicks: null, profile_visits: 30, follows: 4, followers_pct: 40.5 }],
  metrics: [{ client_id: "c1", network: "Instagram", week_start: "2026-12-07", followers: 500, views: 1000, reach: 800, interactions: 85, clicks: null, learning: "Reels funcionou" }],
};

describe("pedido semanal de ideias de post", () => {
  it("leva resultados da semana e pede ideias para a semana seguinte", () => {
    const t = buildWeeklyIdeasPrompt(ds, "c1", "2026-12-07", { comment: "Boa semana", next_steps: "Mais Reels" });
    expect(t).toContain("Lavanderia Teste");
    expect(t).toContain("Como tirar mancha");
    expect(t).toContain("visitas ao perfil 30");
    expect(t).toContain("40,5% das visualizações vieram de seguidores");
    expect(t).toContain("59,5% não seguidores");
    expect(t).toContain("Boa semana");
    expect(t).toContain("Oferta de verão"); // já planejado na semana 14–20/12
    expect(t).toContain("14/12"); // semana a planejar
    expect(t).toContain("no máximo 3 post(s)");
  });
  it("cliente inexistente dá erro legível", () => {
    expect(() => buildWeeklyIdeasPrompt(ds, "x", "2026-12-07")).toThrow("Cliente não encontrado.");
  });
});
