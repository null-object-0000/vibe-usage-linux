import { expect, it, vi } from "vitest";
import { QuotaReads } from "./quotaReads";
import { quotaAge } from "./pace";

const value = {
  id: "antigravity",
  status: "ok",
  source: "cache",
  failureReason: "timedOut",
  fetchedAt: new Date(0).toISOString(),
  meters: [{ label: "5h", utilization: 15 }],
};

it("shares pending reads, cools down from completion and allows manual refresh", async () => {
  vi.useFakeTimers();
  try {
    const reads = new QuotaReads();
    const fetch = vi.fn(async () => value);
    const first = reads.read(value.id, false, fetch);
    vi.advanceTimersByTime(90000);
    expect(reads.read(value.id, true, fetch)).toBe(first);
    await first;
    vi.advanceTimersByTime(59999);
    await reads.read(value.id, false, fetch);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await reads.read(value.id, false, fetch);
    await reads.read(value.id, true, fetch);
    expect(fetch).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});

it("marks failed reads only with current plan meters at least half an hour old", () => {
  const now = 1800000;
  expect(quotaAge(value, now - 1)?.old).toBe(false);
  expect(quotaAge(value, now)).toEqual({
    old: true,
    note: "30 分钟前读取 · 读取超时",
  });
  expect(
    quotaAge({ ...value, dataAsOf: new Date(now).toISOString() }, now)?.old,
  ).toBe(false);
  expect(quotaAge({ ...value, failureReason: undefined }, now)?.old).toBe(
    false,
  );
  expect(
    quotaAge(
      { ...value, meters: [{ ...value.meters[0], resetsAt: value.fetchedAt }] },
      now,
    )?.old,
  ).toBe(false);
  expect(
    quotaAge(
      { ...value, meters: [{ ...value.meters[0], id: "on-demand" }] },
      now,
    )?.old,
  ).toBe(false);
});
