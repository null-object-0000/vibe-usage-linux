import { it, expect } from "vitest";
import { bigNumber, chartLabels, duration, peakText } from "./recent";

it("rounds costs to decimal tenths after conversion", () => {
  expect(bigNumber(1.4499999999999997, 0)).toBe("$1.5");
  expect(bigNumber(0.35, 0, true)).toBe("¥2.5");
  expect(bigNumber(0.049, 0)).toBe("<$0.1");
  expect(bigNumber(0, 0)).toBe("$0.0");
  expect(peakText(8.9, 0, false, false)).toBe("$8.9");
});
it("promotes a rounded token amount and preserves tiny amounts", () => {
  expect(bigNumber(850, 1)).toBe("0.9K");
  expect(bigNumber(999950, 1)).toBe("1.0M");
  expect(bigNumber(99999500, 2, false, true)).toBe("1.0亿");
  expect(bigNumber(49, 2)).toBe("<0.1K");
  expect(bigNumber(0, 2)).toBe("0.0");
});
it("distinguishes unavailable time, zero and short activity", () => {
  expect(bigNumber(NaN, 3)).toBe("—");
  expect(bigNumber(0, 3)).toBe("0.0h");
  expect(bigNumber(179, 3)).toBe("<0.1h");
  expect(bigNumber(2880, 3)).toBe("0.8h");
  expect(duration(19 * 3600 + 300, true)).toBe("19h 05m");
  expect(duration(3600, true)).toBe("1h");
  expect(duration(30, true)).toBe("30s");
});
it("labels clipped hours, midnight, and weekly spans", () => {
  const start = +new Date(2026, 11, 10, 16),
    h = 3600000,
    now = start + 24.5 * h;
  const labels = chartLabels(
    Array.from({ length: 25 }, (_, i) => start + i * h),
    start + 0.5 * h,
    now,
    true,
    now,
  );
  expect(labels.start).toBe("昨天 16:00");
  expect(labels.period(0)).toBe("昨天 16:30–17:00");
  expect(labels.period(7)).toBe("昨天 23:00–24:00");
  expect(labels.end).toBe("现在");
  const day = +new Date(2026, 11, 1);
  expect(chartLabels([day], day, day + 7 * 24 * h, false, now).period(0)).toBe(
    "12/1–12/7",
  );
});
