export const dimensions = {
  hostname: "终端",
  source: "工具",
  model: "模型",
  project: "项目",
};
export type Dimension = keyof typeof dimensions;
export type Filters = Partial<Record<Dimension, string | string[]>>;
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
    since?: string;
    series: {
      periodStart: string;
      activeSeconds: number;
      workSeconds?: number;
    }[];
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
    if (
      dates.length !== 2 ||
      dates.some(
        (d) =>
          !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
          !Number.isFinite(Date.parse(d)) ||
          new Date(d).toISOString().slice(0, 10) !== d,
      ) ||
      dates[0] < "2023-01-01" ||
      Date.parse(dates[1] + "T00:00:00") > now
    )
      throw Error("日期须在 2023 年 1 月 1 日至今天之间");
    start.setTime(Date.parse(dates[0] + "T00:00:00"));
    end.setTime(Date.parse(dates[1] + "T23:59:59.999"));
  } else if (period !== "今天")
    start.setDate(start.getDate() - parseInt(period) + 1);
  if (!Number.isFinite(+start + +end) || end < start)
    throw Error("结束日期不能早于开始日期");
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
    points.set(t, [0, 0, 0, 0, 0, 0, 0]);
    const date = new Date(t);
    t = span.hourly ? t + 3600000 : date.setDate(date.getDate() + 1);
  }
  const totals = [0, 0, 0, data.activity?.activeSeconds ?? NaN];
  const groups = new Map<Dimension, Map<string, number>>();
  for (const d of Object.keys(dimensions) as Dimension[])
    groups.set(d, new Map());
  const costs = new Map<Dimension, Map<string, number>>();
  for (const d of groups.keys()) costs.set(d, new Map());
  const tokens = [0, 0, 0, 0];
  for (const b of data.buckets) {
    if (!matches(b, filters)) continue;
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
      const name =
        k === "model" ? (data.names?.models?.[b.model] ?? b.model) : b[k];
      const amounts = costs.get(k)!;
      amounts.set(
        name,
        (amounts.get(name) ?? 0) + (Number(b.estimatedCost) || 0),
      );
      g.set(name, (g.get(name) || 0) + sum);
    }
  }
  for (const s of data.activity?.series ?? []) {
    const p = points.get(key(Date.parse(s.periodStart)));
    if (p) {
      p[3] += s.activeSeconds;
      p[6] += s.workSeconds ?? 0;
    }
  }
  const rows = [...points];
  const series: typeof rows = [];
  for (const [i, row] of rows.entries()) {
    if (rows.length <= 60 || span.hourly || !i || (rows.length - i) % 7 === 0)
      series.push(row);
    else row[1].forEach((v, j) => (series.at(-1)![1][j] += v));
  }
  return { totals, tokens, groups, costs, points: series };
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

export function matches(b: Bucket, f: Filters) {
  return Object.entries(f).every(([k, v]) =>
    Array.isArray(v)
      ? !v.length || v.includes(b[k as Dimension])
      : !v || v === b[k as Dimension],
  );
}
const mapping = {
  tools: "source",
  models: "model",
  terminals: "hostname",
} as const;
export function skinData(
  data: Data,
  filters: Filters,
  stats: ReturnType<typeof summarize>,
) {
  const display = (d: Dimension, v: string) =>
    d === "model" ? (data.names?.models?.[v] ?? v) : v;
  const options: Record<string, { id: string; name: string }[]> = {},
    selected: Record<string, string[]> = {};
  for (const [key, d] of Object.entries(mapping)) {
    const values = filters[d];
    selected[key] = [
      ...new Set(
        (Array.isArray(values) ? values : values ? [values] : []).map((v) =>
          display(d, v),
        ),
      ),
    ];
    options[key] = [...new Set(data.buckets.map((b) => display(d, b[d])))]
      .map((id) => ({
        id,
        name:
          (d === "source" ? (data.names?.sources?.[id] ?? id) : id) || "未知",
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  const rankings: Record<string, object[]> = {};
  for (const [key, d] of Object.entries({
    ...mapping,
    projects: "project",
  } as const)) {
    rankings[key.slice(0, -1)] = [...stats.groups.get(d)!]
      .map(([id, tokens]) => {
        const costUsd = stats.costs.get(d)!.get(id) ?? 0;
        return {
          id,
          name:
            (d === "source" ? (data.names?.sources?.[id] ?? id) : id) || "未知",
          costUsd,
          tokens,
          costShare: stats.totals[0] ? costUsd / stats.totals[0] : 0,
          tokenShare: stats.totals[1] ? tokens / stats.totals[1] : 0,
        };
      })
      .sort(
        (a, b) =>
          b.costUsd - a.costUsd ||
          b.tokens - a.tokens ||
          a.id.localeCompare(b.id),
      );
  }
  return { options, filters: selected, rankings };
}
export function parseSelection(
  data: Data,
  current: Filters,
  args: Record<string, unknown>,
) {
  const next = { ...current };
  for (const [key, list] of Object.entries(args)) {
    if (!Object.hasOwn(mapping, key) || !Array.isArray(list)) return null;
    const d = mapping[key as keyof typeof mapping];
    const label = (v: string) =>
      d === "model" ? (data.names?.models?.[v] ?? v) : v;
    const raw = current[d];
    const valid = [
      ...new Set([
        ...data.buckets.map((b) => b[d]),
        ...(Array.isArray(raw) ? raw : raw ? [raw] : []),
      ]),
    ];
    if (list.some((id) => !valid.some((v) => label(v) === id))) return null;
    if (list.length) next[d] = valid.filter((v) => list.includes(label(v)));
    else delete next[d];
  }
  return next;
}

export const cnyPerUsd = 7;
export function panelNumber(
  n: number,
  index: number,
  cny = false,
  chinese = false,
) {
  if (!Number.isFinite(n) || n < 0) return "—";
  if (index === 0) {
    const value = n * (cny ? cnyPerUsd : 1);
    return (
      (cny ? "￥" : "$") + value.toFixed(value > 0 && value < 0.01 ? 4 : 2)
    );
  }
  if (index !== 1 && index !== 2) return format(n, index);
  const base = chinese ? 10000 : 1000;
  const units = chinese ? ["", "万", "亿"] : ["", "K", "M", "B"];
  if (n < base) return String(n);
  for (let i = 1; i < units.length; i++) {
    const rounded = Number((n / base ** i).toPrecision(3));
    if (rounded < base || i === units.length - 1) return rounded + units[i];
  }
  return String(n);
}
