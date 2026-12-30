import { expect, it } from "vitest";
import { range, summarize, type Data } from "./summary";
const now = Date.now(),
  span = range("24H", [], now);
const b = {
  source: "codex",
  project: "p",
  model: "m",
  hostname: "h",
  bucketStart: new Date(now).toISOString(),
  estimatedCost: 1,
  inputTokens: 5,
  outputTokens: 7,
  cachedInputTokens: 11,
  reasoningOutputTokens: 2,
  cacheCreation5mTokens: 3,
  cacheCreation1hTokens: 4,
};
const data: Data = {
  buckets: [b, { ...b, source: "other" }],
  activity: {
    activeSeconds: 75,
    workSeconds: 100,
    series: [{ periodStart: b.bucketStart, activeSeconds: 75 }],
  },
};
it("counts both cache writes in input and only reads as cache", () => {
  const s = summarize(data, { source: "codex" }, span);
  expect(s.totals).toEqual([1, 32, 11, 75]);
  expect(s.tokens).toEqual([12, 7, 2, 11]);
  expect(s.points.at(-1)?.[1].slice(0, 4)).toEqual(s.totals);
});
it("uses the server union and preserves an unavailable duration", () => {
  expect(summarize(data, {}, span).totals[3]).toBe(75);
  expect(summarize({ ...data, activity: null }, {}, span).totals[3]).toBeNaN();
});
it("includes both custom dates and rejects reversed bounds", () => {
  const dates = ["2026-01-05", "2026-01-06"];
  expect(summarize(data, {}, range("自定义", dates, now)).points.length).toBe(
    2,
  );
  expect(() => range("自定义", dates.reverse(), now)).toThrow();
});

import { skinData, parseSelection } from "./summary";
it("merges display models, ranks by cost and accepts multi-select atomically", () => {
  const d = {
    ...data,
    names: { models: { m: "Model", alias: "Model" } },
    buckets: [b, { ...b, model: "alias", source: "other", estimatedCost: 3 }],
  };
  const info = skinData(d, {}, summarize(d, {}, span));
  expect(info.rankings.model).toEqual([
    {
      id: "Model",
      name: "Model",
      costUsd: 4,
      tokens: 64,
      costShare: 1,
      tokenShare: 1,
    },
  ]);
  expect(info.rankings.tool[0]).toMatchObject({ id: "other", costShare: 0.75 });
  const f = parseSelection(
    d,
    {},
    { models: ["Model"], tools: ["other", "codex"] },
  )!;
  expect(summarize(d, f, span).totals[1]).toBe(64);
  expect(parseSelection(d, f, { tools: [], terminals: ["bad"] })).toBeNull();
  expect(f.model).toEqual(["m", "alias"]);
});
it("groups 90 calendar days into weeks anchored at the last day", () => {
  const daily = range("90D", [], now);
  const report = summarize(data, {}, daily);
  expect(report.points).toHaveLength(13);
  expect(report.points.at(-1)?.[1][1]).toBe(64);
});
it("supports multi-year windows from 2023 and rejects invalid dates", () => {
  const now = new Date(2026, 11, 30).getTime();
  const span = range("自定义", ["2023-01-01", "2025-12-31"], now);
  expect(span.from).toBe(new Date(2023, 0, 1).getTime());
  expect(span.to + 1).toBe(new Date(2026, 0, 1).getTime());
  expect(
    summarize({ buckets: [], activity: null }, {}, span).points,
  ).toHaveLength(157);
  for (const date of ["2022-12-31", "2024-02-31", "2027-01-01", ""])
    expect(() => range("自定义", [date, date], now)).toThrow();
});
import { panelNumber } from "./summary";
it("matches modern panel precision and switches units at rounded boundaries", () => {
  expect(panelNumber(0.0005, 0)).toBe("$0.0005");
  expect(panelNumber(0.0005, 0, true)).toBe("￥0.0035");
  expect(panelNumber(999950, 1)).toBe("1M");
  expect(panelNumber(12345, 1, false, true)).toBe("1.23万");
  expect(panelNumber(99995000, 1, false, true)).toBe("1亿");
});
