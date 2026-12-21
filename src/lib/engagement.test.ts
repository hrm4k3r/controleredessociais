import { describe, expect, it } from "vitest";
import { cleanHandle, dayDone, isField, TARGETS, weekSummary, type EngRow } from "./engagement";

const row = (client_id: string, day: string, comments: number, extra: Partial<EngRow> = {}): EngRow => ({ client_id, day, comments, groups: 0, replies: 0, dms: 0, notes: null, ...extra });

describe("rotina de engajamento", () => {
  it("o dia só é cumprido ao bater a meta de comentários", () => {
    expect(dayDone(row("a", "2026-12-21", (TARGETS.comments ?? 0) - 1))).toBe(false);
    expect(dayDone(row("a", "2026-12-21", TARGETS.comments ?? 0))).toBe(true);
    expect(dayDone(undefined)).toBe(false);
  });
  it("soma a semana só do cliente pedido e conta os dias cumpridos", () => {
    const rows = [
      row("a", "2026-12-21", 8, { groups: 2, replies: 5, dms: 1 }),
      row("a", "2026-12-22", 3, { replies: 2 }),
      row("a", "2026-12-23", 10),
      row("b", "2026-12-21", 20, { groups: 9 }),
    ];
    expect(weekSummary(rows, "a")).toEqual({ comments: 21, groups: 2, replies: 7, dms: 1, daysDone: 2 });
    expect(weekSummary(rows, "c")).toEqual({ comments: 0, groups: 0, replies: 0, dms: 0, daysDone: 0 });
  });
  it("aceita só os campos conhecidos", () => {
    expect(isField("comments")).toBe(true);
    expect(isField("notes")).toBe(false);
    expect(isField(1)).toBe(false);
  });
  it("limpa o @ digitado ou colado do link do Instagram", () => {
    expect(cleanHandle("@Riotur.Rio")).toBe("riotur.rio");
    expect(cleanHandle("https://www.instagram.com/curtamais/?hl=pt")).toBe("curtamais");
    expect(cleanHandle("nome com espaço")).toBe("nome");
    expect(cleanHandle("@@@")).toBe("");
  });
});
