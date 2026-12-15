import { describe, expect, it } from "vitest";
import { analyze, buildMessage, fitOf, MESTREJA_URL } from "./prospeccao-msg";
import type { ProspectInput } from "./prospeccao";

const base: ProspectInput = {
  name: "Eletricista Teste", address: null, neighborhood: null, rating: 5, reviews: 30, phone: "(35) 99999-0000", instagram: null, facebook: null, website: null,
  kind: "Eletricista autônomo", audience: null, strengths: "Preço justo, rapidez, Única avaliação é 5 estrelas", weaknesses: null, presence: "fraco", responds_reviews: "nao",
};

describe("prospecção: encaixe, análise e mensagem", () => {
  it("encaixe no Mestre Já", () => {
    expect(fitOf({ name: "X", kind: "Eletricista autônomo" })).toBe("sim");
    expect(fitOf({ name: "X", kind: "Eletricista / prestação de serviços 24h" })).toBe("sim");
    expect(fitOf({ name: "X", kind: "Pintor residencial" })).toBe("sim");
    expect(fitOf({ name: "X", kind: "Manutenção predial (inclui elétrica)" })).toBe("talvez");
    expect(fitOf({ name: "X", kind: "Autoelétrica" })).toBe("fora");
    expect(fitOf({ name: "X", kind: "Funilaria e pintura automotiva" })).toBe("fora");
    expect(fitOf({ name: "Cantina", kind: "Restaurante italiano" })).toBe("fora");
  });
  it("mensagem destaca pontos fortes, melhoras e fecha com o Mestre Já", () => {
    const m = buildMessage(base);
    expect(m).toContain("nota 5,0 com 30 avaliações");
    expect(m).toContain("preço justo e rapidez");
    expect(m).not.toContain("Única avaliação");
    expect(m).toContain("• um Instagram");
    expect(m).toContain("• responder as avaliações");
    expect(m).toContain("uma outra opção que pode ser boa para você é o cadastro no *Mestre Já*");
    expect(m).toContain("visibilidade");
    expect(m).toContain(MESTREJA_URL);
  });
  it("poucas avaliações: não elogia a nota e sugere pedir avaliações", () => {
    const m = buildMessage({ ...base, rating: 5, reviews: 2, strengths: null });
    expect(m).not.toContain("nota 5,0");
    expect(m).toContain("só 2 avaliações");
  });
  it("fora do perfil: sem convite ao app", () => {
    const m = buildMessage({ ...base, kind: "Restaurante", name: "Cantina" });
    expect(m).not.toContain("Mestre Já");
    expect(analyze({ ...base, kind: "Restaurante", name: "Cantina" }).fit).toBe("fora");
  });
});
