import { describe, expect, it } from "vitest";
import { outrosCitados } from "./client-mentions";

const outros = ["Lavanderia Mundial", "Blessed Lavanderia", "Gula Gula Pizzaria", "Espetinho da Vila"];

describe("aviso de outro cliente no texto", () => {
  it("acusa o nome distintivo de outro cliente", () => {
    expect(outrosCitados(outros, ["Reels da Gula Gula com pizza"])).toEqual(["Gula Gula Pizzaria"]);
    expect(outrosCitados(outros, ["Mesmo dono da Mundial"])).toEqual(["Lavanderia Mundial"]);
  });
  it("não acusa palavra que mais de um cliente tem", () => {
    expect(outrosCitados(outros, ["Pedir o horário da lavanderia"])).toEqual([]);
  });
  it("texto sem outros clientes não gera aviso", () => {
    expect(outrosCitados(outros, ["Confirmar o horário do Natal"])).toEqual([]);
  });
});
