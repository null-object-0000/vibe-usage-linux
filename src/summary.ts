export const dimensions = {
  hostname: "终端",
  source: "工具",
  model: "模型",
  project: "项目",
};
export type Dimension = keyof typeof dimensions;
export type Filters = Partial<Record<Dimension, string>>;
export type Bucket = Record<Dimension, string> & {
  bucketStart: string;
  estimatedCost: number;
  inputTokens: number;
  outputTokens: number;
  reasoningOutputTokens: number;
  cachedInputTokens: number;
  cacheCreation5mTokens?: number;
  cacheCreation1hTokens?: number;
};
export type Data = {
  scope?: string;
  buckets: Bucket[];
  names?: { sources?: Record<string, string>; models?: Record<string, string> };
  activity: null | {
    activeSeconds: number;
    workSeconds: number;
    parallel?: number;
    series: { periodStart: string; activeSeconds: number }[];
  };
};
export const metrics = ["费用", "Token", "缓存", "活跃"];
export const periods = ["今天", "24H", "7D", "30D", "90D", "自定义"];
export function range(period: string, dates: string[], now: number) {
  const end = new Date(now),
    start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (period === "24H") start.setTime(now - 86400000);
  else if (period === "自定义") {
    start.setTime(Date.parse(dates[0] + "T00:00:00"));
    end.setTime(Date.parse(dates[1] + "T23:59:59.999"));
  } else if (period !== "今天")
    start.setDate(start.getDate() - parseInt(period) + 1);
  if (
    !Number.isFinite(+start + +end) ||
    end < start ||
    +end - +start > 91 * 86400000
  )
    throw Error("请选择有效日期，最多 90 天");
  return {
    from: +start,
    to: +end,
    hourly:
      period === "今天" ||
      period === "24H" ||
      (period === "自定义" && dates[0] === dates[1]),
  };
}
export function summarize(
  data: Data,
  filters: Filters,
  span: ReturnType<typeof range>,
) {
  const points = new Map<number, number[]>();
  function key(time: number) {
    const date = new Date(time);
    if (span.hourly) date.setMinutes(0, 0, 0);
    else date.setHours(0, 0, 0, 0);
    return +date;
  }
  for (let t = key(span.from); t <= span.to;) {
    points.set(t, [0, 0, 0, 0, 0, 0]);
    const date = new Date(t);
    t = span.hourly ? t + 3600000 : date.setDate(date.getDate() + 1);
  }
  const totals = [0, 0, 0, data.activity?.activeSeconds ?? NaN];
  const groups = new Map<Dimension, Map<string, number>>();
  for (const d of Object.keys(dimensions) as Dimension[])
    groups.set(d, new Map());
  const tokens = [0, 0, 0, 0];
  for (const b of data.buckets) {
    if (Object.entries(filters).some(([k, v]) => v && b[k as Dimension] !== v))
      continue;
    const values = [
      (b.inputTokens || 0) +
        (b.cacheCreation5mTokens || 0) +
        (b.cacheCreation1hTokens || 0),
      b.outputTokens || 0,
      b.reasoningOutputTokens || 0,
      b.cachedInputTokens || 0,
    ];
    const sum = values.reduce((a, n, i) => {
      tokens[i] += n;
      return a + n;
    }, 0);
    const point = points.get(key(Date.parse(b.bucketStart)));
    if (point) {
      point[4] += values[0];
      point[5] += values[1] + values[2];
    }
    [Number(b.estimatedCost) || 0, sum, values[3]].forEach((n, i) => {
      totals[i] += n;
      if (point) point[i] += n;
    });
    for (const [k, g] of groups) {
      const name = b[k] || "未知";
      g.set(name, (g.get(name) || 0) + sum);
    }
  }
  for (const s of data.activity?.series ?? []) {
    const p = points.get(key(Date.parse(s.periodStart)));
    if (p) p[3] += s.activeSeconds;
  }
  return { totals, tokens, groups, points: [...points] };
}
export function format(n: number, i: number, exact = false) {
  if (!Number.isFinite(n)) return "—";
  if (i === 0) return "$" + n.toFixed(2);
  if (i === 3)
    return n >= 3600
      ? exact
        ? Math.floor(n / 3600) + "h " + Math.floor((n % 3600) / 60) + "m"
        : (n / 3600).toFixed(1) + "h"
      : n >= 60
        ? Math.floor(n / 60) + "m"
        : n + "s";
  return n.toLocaleString("en-US", {
    notation: exact ? "standard" : "compact",
    maximumFractionDigits: 1,
  });
}
