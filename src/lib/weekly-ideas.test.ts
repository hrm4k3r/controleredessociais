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

import { afterEach } from "vitest";
import { networkRows, resultRows, weeklyNetworkOk } from "./aggregate";

describe("restrição temporária das redes semanais", () => {
  const two: Dataset = {
    ...ds,
    accounts: [...ds.accounts, { id: "a2", client_id: "c1", network: "TikTok" }],
    postNetworks: [...ds.postNetworks, { post_id: "p1", network: "TikTok" }],
    results: [...ds.results, { post_id: "p1", network: "TikTok", views: 5, reach: 5, likes: 1, comments: 0, shares: 0, saves: 0, clicks: null }],
  };
  afterEach(() => { process.env.WEEKLY_NETWORKS = "todas"; });
  it("padrão: só Instagram nos números e nos resultados dos posts", () => {
    delete process.env.WEEKLY_NETWORKS;
    expect(weeklyNetworkOk("Instagram")).toBe(true);
    expect(weeklyNetworkOk("TikTok")).toBe(false);
    expect(networkRows(two, "c1", "2026-12-07").map((r) => r.network)).toEqual(["Instagram"]);
    expect(resultRows(two, "c1", "2026-12-07").map((r) => r.network)).toEqual(["Instagram"]);
    expect(buildWeeklyIdeasPrompt(two, "c1", "2026-12-07")).not.toContain("TikTok");
  });
  it("WEEKLY_NETWORKS libera outras redes ou todas", () => {
    process.env.WEEKLY_NETWORKS = "Instagram, TikTok";
    expect(networkRows(two, "c1", "2026-12-07").map((r) => r.network)).toEqual(["Instagram", "TikTok"]);
    process.env.WEEKLY_NETWORKS = "todas";
    expect(weeklyNetworkOk("YouTube")).toBe(true);
  });
});

import { safePostagensBack } from "./params";
describe("volta para a lista de Postagens com os filtros", () => {
  it("aceita só /postagens com semana e cliente", () => {
    expect(safePostagensBack("/postagens?semana=2026-12-14&cliente=a1b2-c3")).toBe("/postagens?semana=2026-12-14&cliente=a1b2-c3");
    expect(safePostagensBack("/postagens")).toBe("/postagens");
    for (const bad of ["https://evil.com", "//evil.com", "/outra?x=1", "/postagens/../x", "/postagens?x=<a>", null, undefined, 5])
      expect(safePostagensBack(bad)).toBeNull();
  });
});

describe("exceção por cliente nas redes semanais", () => {
  afterEach(() => { process.env.WEEKLY_NETWORKS = "todas"; delete process.env.WEEKLY_NETWORKS_CLIENTES; });
  it("Rixxer vê Instagram e YouTube; os demais, só Instagram", () => {
    delete process.env.WEEKLY_NETWORKS; // padrão: Instagram
    expect(weeklyNetworkOk("YouTube", "Rixxer")).toBe(true);
    expect(weeklyNetworkOk("Instagram", "rixxer")).toBe(true);
    expect(weeklyNetworkOk("TikTok", "Rixxer")).toBe(false);
    expect(weeklyNetworkOk("YouTube", "Lavanderia Mundial")).toBe(false);
    expect(weeklyNetworkOk("Instagram", "Lavanderia Mundial")).toBe(true);
  });
  it("variável WEEKLY_NETWORKS_CLIENTES troca a exceção", () => {
    delete process.env.WEEKLY_NETWORKS;
    process.env.WEEKLY_NETWORKS_CLIENTES = "Rixxer=todas;Paradise Sup & Surf=Instagram|Facebook";
    expect(weeklyNetworkOk("TikTok", "Rixxer")).toBe(true);
    expect(weeklyNetworkOk("Facebook", "Paradise Sup & Surf")).toBe(true);
    expect(weeklyNetworkOk("Facebook", "Outro")).toBe(false);
  });
});
