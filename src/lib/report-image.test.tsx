import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { buildReport } from "./aggregate";
import { renderReportPng } from "./report-image";
import { SAMPLE_COMMENT, SAMPLE_STEPS, sampleDataset } from "./fixtures/sample";

// Gera os PNGs de amostra em $REPORT_OUT (se definido) e confere dimensões 1080x1920.
describe("relatório stories", () => {
  for (const [name, n, rep] of [["6redes", 6, 1], ["2redes", 2, 1], ["6redes-textolongo", 6, 6], ["4redes-textolongo", 4, 6], ["3redes", 3, 1]] as const) {
    it(`renderiza 1080x1920 (${name})`, async () => {
      const data = buildReport(sampleDataset(n), "c1", "2026-11-16", { comment: SAMPLE_COMMENT.repeat(rep), next_steps: SAMPLE_STEPS.repeat(rep) });
      const png = await renderReportPng(data);
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect(png.readUInt32BE(16)).toBe(1080);
      expect(png.readUInt32BE(20)).toBe(1920);
      if (process.env.REPORT_OUT) fs.writeFileSync(`${process.env.REPORT_OUT}/${name}.png`, png);
    }, 30000);
  }

  for (const [name, n, rep] of [["6redes-publico", 6, 1], ["2redes-publico", 2, 1], ["6redes-textolongo-publico", 6, 6]] as const) {
    it(`renderiza com "quem viu" (${name})`, async () => {
      const ds = sampleDataset(n);
      ds.results = ds.results.map((r) => ({ ...r, followers_pct: r.network === "Instagram" ? 62 : r.network === "Facebook" ? 35 : null }));
      const data = buildReport(ds, "c1", "2026-11-16", { comment: SAMPLE_COMMENT.repeat(rep), next_steps: SAMPLE_STEPS.repeat(rep) });
      expect(data.audience.length).toBeGreaterThan(0);
      const png = await renderReportPng(data);
      expect(png.readUInt32BE(20)).toBe(1920);
      if (process.env.REPORT_OUT) fs.writeFileSync(`${process.env.REPORT_OUT}/${name}.png`, png);
    }, 30000);
  }
});
