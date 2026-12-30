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
