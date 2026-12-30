import { expect, it } from "vitest";
import { available, parseSummary } from "./summary";
it("reads CLI totals and only the tool table", () => {
  const report = parseSummary(
    "**总览**: $12.43 · 3.2M tokens · 15 sessions · 1.5h active\n## 按工具\n| Codex | $12.43 | 3.2M | 100% |\n## 按模型\n| other | $12.43 | 3.2M | 100% |",
  );
  expect(report?.cost).toBe("12.43");
  expect(report?.tools).toEqual([
    { name: "Codex", cost: "$12.43", tokens: "3.2M", share: 100 },
  ]);
});
it("distinguishes empty results from incompatible output", () => {
  expect(parseSummary("暂无数据。")).toBeNull();
  expect(() => parseSummary("")).toThrow();
});
it("hides stale and reset quotas", () => {
  const w = { reset: 100000, remaining: 40, minutes: 300 };
  const at = new Date(0).toISOString();
  expect(available(at, w, 1000)).toBe(true);
  expect(available(at, w, 86400000)).toBe(false);
  expect(available(at, { ...w, reset: 1 }, 1000)).toBe(false);
});
