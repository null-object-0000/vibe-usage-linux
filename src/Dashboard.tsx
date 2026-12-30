import { useState, useEffect } from "react";
import {
  metrics,
  periods,
  range,
  summarize,
  dimensions,
  format,
  type Dimension,
  type Filters,
  type Data,
} from "./summary";
import { Skin } from "./Skin";
import { call, stamp, type Quota } from "./api";

function Chart({
  classic,
  points,
  index,
  hourly,
}: {
  classic: boolean;
  points: [number, number[]][];
  index: number;
  hourly: boolean;
}) {
  const [cursor, set] = useState<number>();
  const peak = Math.max(...points.map((p) => p[1][index]), 0);
  const xy = points.map(([, v], i) => [
    points.length === 1 ? 220 : (i * 440) / (points.length - 1),
    120 - (v[index] / (peak || 1)) * 107,
  ]);
  const path = xy.map(([x, y], i) => (i ? "L" : "M") + x + " " + y).join(" ");
  const i = Math.min(cursor ?? xy.length - 1, xy.length - 1);
  const label = (t: number) =>
    new Date(t).toLocaleString(
      "zh-CN",
      hourly
        ? { hour: "2-digit", minute: "2-digit" }
        : { month: "numeric", day: "numeric" },
    );
  return (
    <div
      className="chart"
      onMouseLeave={() => set(undefined)}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        set(
          Math.max(
            0,
            Math.round(((e.clientX - r.left) / r.width) * (xy.length - 1)),
          ),
        );
      }}
    >
      <small>
        {cursor === undefined
          ? "峰值 " + format(peak, index)
          : stamp(points[i][0]) +
            " · " +
            format(points[i][1][index], index, true)}
      </small>
      <svg viewBox="0 0 440 125" preserveAspectRatio="none">
        <defs>
          <linearGradient id="fade" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".30" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
          </linearGradient>
        </defs>
        {[13, 67, 120].map((y) => (
          <path
            key={y}
            d={"M0 " + y + "h440"}
            stroke="currentColor"
            strokeOpacity=".16"
            strokeDasharray="3 4"
          />
        ))}
        {classic ? (
          xy.map(([x, y], j) => (
            <rect
              key={j}
              x={x - 170 / xy.length}
              y={y}
              width={340 / xy.length}
              height={Math.max(1, 120 - y)}
              rx="2"
              fill="currentColor"
              opacity={i === j ? 1 : 0.62}
            />
          ))
        ) : (
          <>
            <path d={path + " L440 120H0Z"} fill="url(#fade)" />
            <path
              d={path}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path
              d={"M" + xy[i][0] + " 0V120"}
              stroke="currentColor"
              opacity=".28"
            />
            <circle cx={xy[i][0]} cy={xy[i][1]} r="3" fill="currentColor" />
          </>
        )}
      </svg>
      <div className="row">
        {[0, 0.33, 0.66, 1].map((p) => (
          <small key={p}>
            {label(points[Math.round((points.length - 1) * p)][0])}
          </small>
        ))}
      </div>
    </div>
  );
}
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
  .toISOString()
  .slice(0, 10);
export function Dashboard({
  skin,
  preview = false,
  onAction,
  used = false,
  sync,
  quotas,
  classic,
  tick,
  tray,
  filters,
  change,
}: {
  skin: string;
  preview?: boolean;
  onAction?: (name: string, args: Record<string, string>) => boolean;
  used?: boolean;
  sync?: object;
  quotas: Quota[];
  classic: boolean;
  tick: number;
  tray: boolean[];
  filters: Filters;
  change: (f: Filters) => void;
}) {
  const [period, periodSet] = useState("24H"),
    [dates, setDates] = useState([today, today]),
    [filtering, toggle] = useState(false);
  const [native, restore] = useState(false);
  const [metric, select] = useState(0),
    [exact, setExact] = useState(false);
  const [report, save] = useState<{
      data: Data;
      span: ReturnType<typeof range>;
    }>(),
    [error, fail] = useState("");
  useEffect(() => {
    let alive = true;
    fail("");
    try {
      const span = range(period, dates, Date.now());
      call<Data>("usage", { ...span, filters })
        .then((data) => {
          if (alive) save({ data, span });
        })
        .catch((e) => {
          if (alive) fail(String(e));
        });
    } catch (e) {
      fail(String(e));
    }
    return () => {
      alive = false;
    };
  }, [period, dates, tick, filters]);
  const data = report?.data;
  const stats = report && summarize(report.data, filters, report.span);
  const allStats = report && summarize(report.data, {}, report.span);
  const title =
    allStats && !error
      ? tray
          .map((v, i) => (v ? format(allStats.totals[i], i) : ""))
          .filter(Boolean)
          .join(" · ")
      : "";
  useEffect(() => {
    if (!preview) void call("title", title);
  }, [title]);
  const name = (d: Dimension, v: string) =>
    (d === "source"
      ? data?.names?.sources?.[v]
      : d === "model"
        ? data?.names?.models?.[v]
        : null) ?? v;
  return (
    <section>
      <div className="row">
        <h2>近期消耗</h2>
        <nav>
          {periods.slice(0, 5).map((p) => (
            <button
              key={p}
              aria-pressed={period === p}
              onClick={() => {
                save(undefined);
                periodSet(p);
                if (period === p) change({ ...filters });
              }}
            >
              {p}
            </button>
          ))}
          <button
            aria-label="筛选与日期"
            aria-pressed={filtering}
            onClick={() => toggle(!filtering)}
          >
            ☰
          </button>
        </nav>
      </div>
      {filtering && (
        <div className="filters">
          {(Object.keys(dimensions) as Dimension[]).map((d) => (
            <select
              key={d}
              aria-label={dimensions[d]}
              multiple={Array.isArray(filters[d])}
              value={filters[d] || ""}
              onChange={(e) =>
                change({
                  ...filters,
                  [d]: e.target.multiple
                    ? Array.from(
                        e.target.selectedOptions,
                        (o) => o.value,
                      ).filter(Boolean)
                    : e.target.value,
                })
              }
            >
              <option value="">全部{dimensions[d]}</option>
              {[
                ...new Set([
                  ...[filters[d]].flat(),
                  ...(data?.buckets.map((b) => b[d]) ?? []),
                ]),
              ]
                .filter(Boolean)
                .map((v) => (
                  <option key={v} value={v}>
                    {name(d, v!)}
                  </option>
                ))}
            </select>
          ))}
          {dates.map((v, i) => (
            <input
              key={i}
              aria-label={i ? "结束日期" : "开始日期"}
              type="date"
              value={v}
              max={today}
              onChange={(e) => {
                setDates(dates.map((s, j) => (i === j ? e.target.value : s)));
                periodSet("自定义");
                save(undefined);
              }}
            />
          ))}
        </div>
      )}
      {(Object.values(filters).some(Boolean) || period === "自定义") && (
        <button
          className="chip"
          onClick={() => {
            change({});
            if (period === "自定义") periodSet("24H");
          }}
        >
          {[
            period === "自定义" ? dates.join(" – ") : "",
            ...Object.values(filters),
          ]
            .filter(Boolean)
            .join(" · ")}{" "}
          ×
        </button>
      )}
      {error ? (
        <p>{error}</p>
      ) : stats && data ? (
        <>
          {skin && !native ? (
            <>
              <Skin
                key={data.scope}
                data={data}
                filters={filters}
                change={change}
                setDates={setDates}
                preview={preview}
                onAction={onAction}
                used={used}
                sync={sync}
                scope={data.scope ?? ""}
                html={skin}
                period={period}
                stats={stats}
                activity={data.activity}
                span={report!.span}
                quotas={quotas}
                setPeriod={periodSet}
                restore={() => restore(true)}
              />
              {!preview && (
                <button onClick={() => restore(true)}>显示原生面板</button>
              )}
            </>
          ) : (
            <>
              <div className="metrics">
                {metrics.map((m, i) => (
                  <button
                    key={m}
                    aria-pressed={metric === i}
                    title={format(stats.totals[i], i, true)}
                    onClick={() => {
                      setExact(metric === i && !exact);
                      select(i);
                    }}
                  >
                    {m}
                    <strong>
                      {format(stats.totals[i], i, metric === i && exact)}
                    </strong>
                  </button>
                ))}
              </div>
              {filters.model && <small>活跃时长和 AI 工时不按模型过滤</small>}
              {metric === 3 && !data.activity ? (
                <p>未能读取活跃时长</p>
              ) : (
                <Chart
                  classic={classic}
                  points={stats.points}
                  hourly={report!.span.hourly}
                  index={metric}
                />
              )}
            </>
          )}
          <details>
            <summary>详情</summary>
            {data.activity && (
              <p>
                AI 工时 {format(data.activity.workSeconds, 3, true)}　平均并行{" "}
                {data.activity.parallel?.toFixed(1) ?? "—"}
              </p>
            )}
            <h3>Token 构成</h3>
            {["输入（含缓存写入）", "输出", "推理", "缓存读取"].map((n, i) => (
              <div className="row" key={n}>
                {n}
                <span>{format(stats.tokens[i], 1, true)}</span>
              </div>
            ))}
            {[...stats.groups].map(([d, g]) => (
              <div key={d}>
                <h3>{dimensions[d]}分布 · Token</h3>
                {[...g]
                  .sort((a, b) => b[1] - a[1])
                  .map(([v, n]) => (
                    <button
                      key={v}
                      className="row line"
                      onClick={() =>
                        change({
                          ...filters,
                          [d]:
                            d === "model"
                              ? data.buckets
                                  .filter((b) => name("model", b.model) === v)
                                  .map((b) => b.model)
                              : v,
                        })
                      }
                    >
                      <span>{name(d, v)}</span>
                      {format(n, 1)}
                    </button>
                  ))}
              </div>
            ))}
          </details>
        </>
      ) : (
        <p>读取用量中…</p>
      )}
    </section>
  );
}
