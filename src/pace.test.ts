import { expect, it } from "vitest";
import { pace, alertFor } from "./pace";
const at = Date.now();
const meter = (utilization: number, left: number) => ({
  label: "5h",
  utilization,
  resetsAt: new Date(at + left * 1000).toISOString(),
});
it("distinguishes pace from an absolute threshold", () => {
  expect(pace(meter(82, 3000), at).tone).toBe("neutral");
  expect(pace(meter(65, 9000), at).tone).toBe("amber");
  expect(pace(meter(89, 9000), at).tone).toBe("red");
  expect(pace(meter(55, 9000), at).tone).toBe("neutral");
  expect(pace(meter(65, 17000), at).tone).toBe("neutral");
  expect(pace(meter(100, 0), at).tone).toBe("neutral");
});
it("suppresses stale quota warnings and prioritizes exhaustion", () => {
  const q = {
    id: "codex",
    source: "local",
    status: "ok",
    fetchedAt: new Date(at).toISOString(),
    meters: [meter(70, 9000), meter(100, 5000)],
  };
  expect(alertFor(q, at).comment).toBe("已用完");
  expect(
    alertFor({ ...q, dataAsOf: new Date(at - 86401000).toISOString() }, at)
      .tone,
  ).toBe("neutral");
});
it("distinguishes separate billing from plan limits", () => {
  const q = {
    id: "cursor",
    source: "live",
    status: "ok",
    fetchedAt: new Date(at).toISOString(),
    meters: [{ ...meter(99, 7200), id: "on-demand" }, meter(65, 9000)],
  };
  expect(alertFor(q, at)).toEqual({ tone: "amber", comment: "超额 15%" });
  expect(
    alertFor({ ...q, meters: [], emptyReason: "limitReached" }, at).tone,
  ).toBe("red");
});
import { classicRows, codexPlan } from "./pace";
it("keeps paid Codex placeholders distinct from free quota and adds metered spend", () => {
  const q = {
    id: "codex",
    status: "ok",
    source: "local",
    fetchedAt: "",
    meters: [{ label: "7d", utilization: 16 }],
  };
  expect(classicRows(q)).toHaveLength(1);
  expect(
    classicRows({ ...q, planLabel: codexPlan("pro") })[0].placeholder,
  ).toBe("不限额");
  expect(
    classicRows({
      ...q,
      planLabel: codexPlan("self_serve_business_prolite"),
    })[0].placeholder,
  ).toBe("近 5 小时无活动");
  expect(
    classicRows({
      ...q,
      id: "claude",
      extraUsage: { enabled: true, limit: 5, spend: 2, utilization: 40 },
    })[1].utilization,
  ).toBe(40);
});
import { skinReadState } from "./pace";
it("translates the CLI's read statuses to the skin interface", () => {
  const q = {
    id: "codex",
    status: "ok",
    source: "local",
    fetchedAt: "",
    meters: [],
  };
  expect(skinReadState(q)).toBe("normal");
  expect(skinReadState({ ...q, pauseReason: "proxyNotDetected" })).toBe(
    "paused",
  );
  expect(
    skinReadState({ ...q, status: "unsupported", signIn: "required" }),
  ).toBe("needsLogin");
  expect(skinReadState({ ...q, status: "expired_credentials" })).toBe(
    "loginExpired",
  );
  expect(
    skinReadState({ ...q, status: "retryable_error", refreshing: true }),
  ).toBe("loading");
  expect(
    skinReadState({
      ...q,
      status: "no_data",
      refreshing: true,
      emptyReason: "limitReached",
    }),
  ).toBe("normal");
});
