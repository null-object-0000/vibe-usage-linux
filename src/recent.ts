import { cnyPerUsd, panelNumber } from "./summary";

// Big figures use one decimal even for whole values. Smaller amounts must
// remain distinguishable from zero and unit promotion happens after rounding.
export function bigNumber(
  value: number,
  index: number,
  cny = false,
  chinese = false,
) {
  if (!Number.isFinite(value) || value < 0) return "—";
  const symbol = index === 0 ? (cny ? "¥" : "$") : "";
  const units =
    index === 3
      ? ["h"]
      : index === 0 || !value
        ? [""]
        : chinese
          ? ["万", "亿"]
          : ["K", "M", "B"];
  const base = chinese ? 10000 : 1000;
  let step = index === 0 ? 1 : index === 3 ? 3600 : !value ? 1 : base;
  let pos = 0;
  const tenths = () =>
    index === 0
      ? Math.round(Number((value * (cny ? cnyPerUsd : 1) * 10).toPrecision(15)))
      : Math.round((value * 10) / step);
  while (pos < units.length - 1 && tenths() >= 10 * base) {
    step *= base;
    pos++;
  }
  const n = tenths();
  return (
    (value > 0 && !n
      ? "<" + symbol + "0.1"
      : symbol + Math.floor(n / 10) + "." + (n % 10)) + units[pos]
  );
}
export function duration(seconds: number, exact = false) {
  if (!Number.isFinite(seconds)) return "—";
  if (seconds <= 0) return "0m";
  if (seconds < 60) return seconds + "s";
  const h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60);
  if (!h) return m + "m";
  if (!exact)
    return (
      Number((seconds / 3600).toFixed(seconds / 3600 >= 99.95 ? 0 : 1)) + "h"
    );
  return h + "h" + (m ? " " + String(m).padStart(2, "0") + "m" : "");
}
export function peakText(
  n: number,
  index: number,
  cny: boolean,
  chinese: boolean,
) {
  if (index === 3) return duration(n);
  const text = panelNumber(n, index, cny, chinese).replace("￥", "¥");
  if (index === 0) {
    const amount = Number(text.slice(1));
    return amount < 0.01
      ? text
      : text[0] +
          Number(amount.toFixed(amount >= 10 ? 0 : amount >= 1 ? 1 : 2));
  }
  if (chinese || !/[KMB]$/.test(text)) return text;
  const amount = Number(text.slice(0, -1));
  return Number(amount.toFixed(amount >= 10 ? 0 : 1)) + text.slice(-1);
}
export function chartLabels(
  starts: number[],
  from: number,
  to: number,
  hourly: boolean,
  now: number,
) {
  // Custom ranges store the last inclusive millisecond of the chosen day.
  if (
    new Date(to).getMilliseconds() === 999 &&
    new Date(to + 1).getHours() === 0 &&
    new Date(to + 1).getMinutes() === 0 &&
    new Date(to + 1).getSeconds() === 0
  )
    to++;
  const date = (t: number) => new Date(t);
  const day = (t: number) => date(t).getMonth() + 1 + "/" + date(t).getDate();
  const time = (t: number) =>
    date(t).getHours() + ":" + String(date(t).getMinutes()).padStart(2, "0");
  const same = (a: number, b: number) =>
    date(a).toDateString() === date(b).toDateString();
  const yesterday = date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const prefix = (t: number) =>
    same(t, now) ? "" : same(t, +yesterday) ? "昨天 " : day(t) + " ";
  const endTime = (t: number) =>
    time(t) === "0:00" &&
    date(t).getSeconds() === 0 &&
    date(t).getMilliseconds() === 0
      ? "24:00"
      : time(t);
  const base = hourly && starts[1] - from < 3599000 ? 1 : 0;
  const third = (starts.length - base) / 3;
  const step = hourly
    ? [1, 2, 3, 4, 6, 8, 12].reduce((a, b) =>
        Math.abs(b - third) < Math.abs(a - third) ? b : a,
      )
    : Math.max(1, Math.round(third));
  const ticks =
    starts.length <= 2
      ? []
      : [base + step, base + 2 * step]
          .filter((i) => i < starts.length)
          .map((i) => ({
            x: (starts[i] - from) / (to - from),
            label: hourly ? time(starts[i]) : day(starts[i]),
          }))
          .filter((t) => t.x > 0.12 && t.x < 0.85);
  return {
    ticks,
    start: hourly ? prefix(starts[0]) + time(starts[0]) : day(starts[0]),
    end:
      Math.abs(to - now) < 1000
        ? hourly
          ? "现在"
          : "今天"
        : hourly
          ? endTime(to)
          : day(to - 1),
    period(i: number) {
      const start = Math.max(from, starts[i]),
        end = starts[i + 1] ?? to;
      return hourly
        ? prefix(start) + time(start) + "–" + endTime(end)
        : same(start, end - 1)
          ? day(start)
          : day(start) + "–" + day(end - 1);
    },
  };
}
