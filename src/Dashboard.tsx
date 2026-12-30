import { curvePath } from "./plot";
import { usePlotLayout } from "./usePlotLayout";
import { RecentFigures } from "./RecentFigures";
import { chartLabels, duration, peakText } from "./recent";
import { glyphs } from "./glyphs";
import { Distribution } from "./Distribution";
import { useState, useEffect, useMemo, useRef } from "react";
import {
  panelNumber,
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
import { call, names, preference, stamp, type Quota } from "./api";

function Chart({
  span,
  rolling,
  since,
  display,
  classic,
  points,
  index,
  hourly,
  loading,
  cny,
  chinese,
  now,
}: {
  span: ReturnType<typeof range>;
  rolling: boolean;
  since?: string;
  display: (n: number, i: number, exact?: boolean) => string;
  classic: boolean;
  points: [number, number[]][];
  index: number;
  hourly: boolean;
  loading: boolean;
  cny: boolean;
  chinese: boolean;
  now: number;
}) {
  const [cursor, set] = useState<number>();
  const resumeAt = useRef(0);
  useEffect(() => {
    const suspend = () => {
      resumeAt.current = performance.now() + 150;
      set(undefined);
    };
    window.addEventListener("wheel", suspend, { capture: true, passive: true });
    window.addEventListener("scroll", suspend, {
      capture: true,
      passive: true,
    });
    return () => {
      window.removeEventListener("wheel", suspend, true);
      window.removeEventListener("scroll", suspend, true);
    };
  }, []);

  const end = (i: number) => points[i + 1]?.[0] ?? span.to;
  const known = (i: number) =>
    index !== 3 || !since || Date.parse(since) < end(i);
  const peak = Math.max(
    ...points.map((p, j) => (known(j) ? p[1][index] : 0)),
    0,
  );
  const labels = chartLabels(
    points.map((p) => p[0]),
    span.from,
    span.to,
    hourly,
    now,
  );
  const xy = points.map(([t, v], i) => [
    classic
      ? ((i + 0.5) * 440) / points.length
      : i === points.length - 1
        ? 440
        : (440 * ((Math.max(t, span.from) + end(i)) / 2 - span.from)) /
          Math.max(1, span.to - span.from),
    classic
      ? 120 - (v[index] / (peak || 1)) * 107
      : 126.5 - (v[index] / (peak || 1)) * 108,
  ]);
  const curve = xy.filter((_, j) => known(j));
  if (known(0) && curve.length && curve[0][0] > 0)
    curve.unshift([0, rolling ? curve[0][1] : 126.5]);
  const path = classic ? "" : curvePath(curve);
  const i = Math.min(cursor ?? xy.length - 1, xy.length - 1);
  const values = points[i][1];
  const rows = !known(i)
    ? []
    : index === 1
      ? [
          ["总 Token", display(values[1], 1)],
          ["输出", display(values[5], 1)],
          ["输入", display(values[4], 1)],
          ["缓存", display(values[2], 1)],
        ]
      : index === 3
        ? [
            [
              "活跃",
              classic ? format(values[3], 3, true) : duration(values[3]),
            ],
            ...(values[6] > 0
              ? [
                  [
                    "AI 工时",
                    classic ? format(values[6], 3, true) : duration(values[6]),
                  ],
                  ...(values[3] > 0
                    ? [
                        [
                          "平均并行",
                          (classic
                            ? values[6] / values[3]
                            : Math.max(1, values[6] / values[3])
                          ).toFixed(1),
                        ],
                      ]
                    : []),
                ]
              : []),
          ]
        : [];
  const peakX = curve.find((p) => p[1] === 18.5)?.[0] ?? 0;
  const plot = usePlotLayout(
    classic,
    peak > 0 ? peakX / 440 : -1,
    xy[i][0] / 440,
    xy[i][1],
    cursor !== undefined,
  );
  const label = (t: number) =>
    new Date(t).toLocaleString(
      "zh-CN",
      hourly
        ? { hour: "2-digit", minute: "2-digit" }
        : { month: "numeric", day: "numeric" },
    );
  return (
    <div
      ref={plot}
      className={classic ? "chart" : "chart modern-chart"}
      onMouseLeave={() => set(undefined)}
      onMouseMove={(e) => {
        if (performance.now() < resumeAt.current) return;
        const r = e.currentTarget.getBoundingClientRect();
        const x = (440 * (e.clientX - r.left)) / r.width;
        set(
          xy.reduce(
            (best, p, j) =>
              Math.abs(p[0] - x) < Math.abs(xy[best][0] - x) ? j : best,
            0,
          ),
        );
      }}
    >
      {classic ? (
        <small>{display(peak, index)}</small>
      ) : (
        peak > 0 && (
          <small className="chart-peak">
            {peakText(peak, index, cny, chinese)}
          </small>
        )
      )}
      {loading && (
        <span className="plot-loading">
          <span className="quota-spin" />
          加载中
        </span>
      )}
      {!loading && cursor !== undefined && (
        <div
          className={"chart-readout" + (rows.length ? " table" : "")}
          style={
            classic
              ? {
                  left: "clamp(82px, " + xy[i][0] / 4.4 + "%, 100% - 82px)",
                  top: Math.max(
                    0,
                    xy[i][1] - (rows.length ? rows.length * 16 + 29 : 20),
                  ),
                }
              : undefined
          }
        >
          <span>
            {!classic
              ? labels.period(i)
              : hourly
                ? stamp(Math.max(points[i][0], span.from))
                : label(points[i][0])}
          </span>
          {rows.length ? (
            rows.map(([k, v]) => (
              <div className="row" key={k}>
                <span>{k}</span>
                <b>{v}</b>
              </div>
            ))
          ) : (
            <b>{known(i) ? display(values[index], index) : "—"}</b>
          )}
        </div>
      )}
      <svg
        viewBox={classic ? "0 0 440 125" : "0 0 440 128"}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="fade" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity="var(--fill-top,.30)" />
            <stop
              offset="1"
              stopColor="currentColor"
              stopOpacity="var(--fill-bottom,.01)"
            />
          </linearGradient>
        </defs>
        {classic &&
          [13, 120].map((y) => (
            <path
              key={y}
              d={"M0 " + y + "h440"}
              stroke="currentColor"
              strokeOpacity=".16"
              strokeDasharray="3 4"
            />
          ))}
        {!classic && (
          <>
            <path d="M0 127.5h440" stroke="currentColor" opacity=".14" />
            {labels.ticks.map((t) => (
              <path
                className="axis-tick"
                key={t.x}
                d={"M" + t.x * 440 + " 124v4"}
                stroke="currentColor"
                opacity=".2"
              />
            ))}
          </>
        )}
        {classic
          ? xy.map(
              ([x, y], j) =>
                known(j) && (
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
                ),
            )
          : curve.length > 0 && (
              <>
                <path
                  d={path + " L440 128H" + curve[0][0] + "Z"}
                  fill="url(#fade)"
                />
                <path
                  d={path}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeOpacity=".92"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle
                  className="end-dot"
                  cx={curve.at(-1)![0]}
                  cy={curve.at(-1)![1]}
                  r="3"
                  fill="currentColor"
                />
                {!loading && cursor !== undefined && known(i) && (
                  <>
                    <path
                      d={"M" + xy[i][0] + " " + xy[i][1] + "V128"}
                      stroke="currentColor"
                      opacity=".3"
                    />
                    <circle
                      className="hover-dot"
                      cx={xy[i][0]}
                      cy={xy[i][1]}
                      r="4"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                  </>
                )}
              </>
            )}
      </svg>
      {!classic ? (
        <div className="chart-axis">
          <small>{labels.start}</small>
          {labels.ticks.map((t) => (
            <small key={t.x} style={{ left: t.x * 100 + "%" }}>
              {t.label}
            </small>
          ))}
          <small>{labels.end}</small>
        </div>
      ) : (
        <div className="row">
          {[0, 0.33, 0.66, 1].map((p) => (
            <small key={p}>
              {p === 1 && Math.abs(points.at(-1)![0] - Date.now()) < 3600000
                ? "现在"
                : label(points[Math.round((points.length - 1) * p)][0])}
            </small>
          ))}
        </div>
      )}
    </div>
  );
}
function Figure({ value }: { value: string }) {
  const parts = /^([$￥]?)([0-9,]+)(.*)$/.exec(value);
  return parts ? (
    <>
      <span>{parts[1]}</span>
      {parts[2]}
      <span>{parts[3]}</span>
    </>
  ) : (
    <>{value}</>
  );
}
export function Dashboard({
  scope,
  skin,
  preview = false,
  onAction,
  used = false,
  sync,
  quotas,
  classic,
  tick,
  tray,
  filters: manual,
  subscription,
  clearSubscription,
  change,
}: {
  scope?: string;
  subscription?: string;
  clearSubscription?: () => void;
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
  const filters = useMemo(
    () =>
      subscription
        ? {
            ...manual,
            source:
              subscription === "claude"
                ? "claude-code"
                : subscription === "opencode-go"
                  ? "opencode"
                  : subscription,
          }
        : manual,
    [manual, subscription],
  );
  const [cny, yuan] = useState(false),
    [chinese, wan] = useState(false);
  const display = (n: number, i: number, exact = false) =>
    classic || (exact && i !== 0)
      ? format(n, i, exact)
      : panelNumber(n, i, cny, chinese).replace("￥", "¥");
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  const [draft, edit] = useState([today, today]),
    [dimension, choose] = useState<Dimension>("hostname");
  const [period, periodSet] = useState("24H"),
    [dates, setDates] = useState([today, today]),
    [filtering, toggle] = useState(false);
  const [byCost, cost] = useState(true);
  const [native, restore] = useState(false);
  const [metric, select] = useState(() =>
      classic
        ? 0
        : Math.max(0, metrics.indexOf(preference("recentUsageMetric", ""))),
    ),
    [exact, setExact] = useState(false);
  const [saved, save] = useState<{
      fingerprint: string;
      scope?: string;
      period: string;
      filters: Filters;
      dates: string[];
      data: Data;
      now: number;
      span: ReturnType<typeof range>;
    }>(),
    [error, fail] = useState("");
  const fingerprint = JSON.stringify([scope, period, dates, filters]);
  const [loading, pending] = useState(true);
  const requested = useMemo(() => {
    const now = Date.now();
    try {
      return { period, now, span: range(period, dates, now) };
    } catch (invalid) {
      return { period, now, span: range("24H", [], now), invalid };
    }
  }, [period, dates, tick, filters, scope]);
  const same = saved?.fingerprint === fingerprint;
  const retaining =
    !!saved &&
    !same &&
    saved.scope === scope &&
    !error &&
    ((skin && !native) || !classic);
  const report = same || retaining ? saved : undefined;
  useEffect(() => {
    let alive = true;
    pending(true);
    fail("");
    try {
      if (requested.invalid) throw requested.invalid;
      const span = requested.span;
      call<Data>("usage", { ...span, filters, scope })
        .then((data) => {
          if (alive)
            save((prev) => {
              if (
                prev &&
                prev.data.scope === data.scope &&
                !data.activity &&
                prev.fingerprint === fingerprint
              )
                data.activity = prev.data.activity;
              return {
                data,
                scope,
                span,
                now: requested.now,
                fingerprint,
                period,
                dates,
                filters,
              };
            });
        })
        .catch((e) => {
          if (alive) fail(String(e));
        })
        .finally(() => {
          if (alive) pending(false);
        });
    } catch (e) {
      pending(false);
      fail(String(e));
    }
    return () => {
      alive = false;
    };
  }, [scope, period, dates, tick, filters]);
  const data = saved?.data;

  const stats = report && summarize(report.data, report.filters, report.span);
  const empty = !stats?.groups.get("source")?.size;
  const allStats = report && summarize(report.data, {}, report.span);
  const title =
    allStats && same && !error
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
  useEffect(() => restore(false), [skin]);
  if (skin && !native) {
    const figures =
      !report || (!same && error) ? "none" : same ? "fresh" : "stale";
    const sample = figures === "none" ? undefined : report;
    const source = sample?.data ?? { buckets: [], activity: null };
    const span = sample?.span ?? requested.span;
    return (
      <div className="skin-host">
        <Skin
          key={scope}
          data={source}
          filters={filters}
          requested={requested}
          loading={loading || (!same && !error)}
          failed={!!error}
          figures={figures}
          change={change}
          setDates={setDates}
          preview={preview}
          onAction={onAction}
          used={used}
          sync={sync}
          scope={scope ?? data?.scope ?? ""}
          html={skin}
          period={sample?.period ?? period}
          stats={summarize(source, filters, span)}
          activity={same ? source.activity : null}
          span={span}
          quotas={quotas}
          setPeriod={periodSet}
          restore={() => restore(true)}
        />

        {!preview && (
          <button className="skin-restore" onClick={() => restore(true)}>
            显示原生面板
          </button>
        )}
        {error && (
          <div role="alert">
            {error}
            {same ? " · 显示上次读取的数据" : ""}
          </div>
        )}
      </div>
    );
  }
  return (
    <section>
      <div className="row">
        <div className="row usage-title">
          <h2>近期消耗</h2>
          {subscription && (
            <button
              className="chip subscription"
              aria-label={"取消只看" + names[subscription]}
              title="看全部"
              onClick={clearSubscription}
            >
              <svg
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="currentColor"
                fillRule="evenodd"
                aria-hidden="true"
              >
                {glyphs[subscription]?.map((d, i) => (
                  <path key={i} d={d} />
                ))}
              </svg>
              {names[subscription]} <span>×</span>
            </button>
          )}
        </div>
        <nav>
          {periods.slice(0, 5).map((p) => (
            <button
              key={p}
              aria-pressed={period === p}
              onClick={() => {
                if (classic && (!skin || native)) save(undefined);
                periodSet(p);
                if (period === p) change({ ...manual });
              }}
            >
              {p}
            </button>
          ))}
          <button
            aria-label="筛选与日期"
            aria-pressed={filtering}
            onClick={() => {
              edit(dates);
              toggle(!filtering);
            }}
          >
            <svg width="14" height="12" stroke="currentColor">
              <path d="M1 3h12M3 6h8M5 9h4" />
            </svg>
          </button>
        </nav>
      </div>
      {filtering && (
        <div className="filter-panel">
          <nav>
            {(Object.keys(dimensions) as Dimension[]).map((d) => (
              <button
                key={d}
                aria-pressed={d === dimension}
                onClick={() => choose(d)}
              >
                {dimensions[d]}
              </button>
            ))}
            <button onClick={() => change({})}>清空</button>
          </nav>
          <div className="options">
            {Array.from(new Set(data?.buckets.map((b) => b[dimension])))
              .filter(Boolean)
              .sort()
              .map((v) => {
                const values = [manual[dimension] ?? ""].flat().filter(Boolean);
                return (
                  <label key={v}>
                    <input
                      type="checkbox"
                      checked={values.includes(v)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...values, v]
                          : values.filter((x) => x !== v);
                        change({
                          ...manual,
                          [dimension]: next.length > 1 ? next : next[0] || "",
                        });
                      }}
                    />
                    {name(dimension, v)}
                  </label>
                );
              })}
          </div>
          <div className="date-row">
            {draft.map((v, i) => (
              <input
                key={i}
                aria-label={i ? "结束日期" : "开始日期"}
                type="date"
                min="2023-01-01"
                max={today}
                value={v}
                onChange={(e) =>
                  edit(draft.map((x, j) => (j === i ? e.target.value : x)))
                }
              />
            ))}
            <button
              className="accent"
              onClick={() => {
                try {
                  range("自定义", draft, Date.now());
                  setDates([...draft]);
                  periodSet("自定义");
                  if (classic && (!skin || native)) save(undefined);
                  toggle(false);
                  fail("");
                } catch (e) {
                  fail((e as Error).message);
                }
              }}
            >
              应用
            </button>
          </div>
        </div>
      )}
      {(Object.values(manual).some(Boolean) || period === "自定义") && (
        <button
          className="chip"
          onClick={() => {
            change({});
            if (period === "自定义") periodSet("24H");
          }}
        >
          {[
            period === "自定义" ? dates.join(" – ") : "",
            ...Object.values(manual),
          ]
            .filter(Boolean)
            .join(" · ")}{" "}
          ×
        </button>
      )}
      {error && (
        <p role="alert">
          {error}
          {stats ? " · 显示上次读取的数据" : ""}
        </p>
      )}
      {stats && data ? (
        <div
          className="usage-figures"
          inert={!!retaining}
          aria-busy={!!retaining}
        >
          {classic ? (
            <div className="metrics">
              {metrics.map((m, i) => (
                <button
                  key={m}
                  aria-pressed={metric === i}
                  title={format(stats.totals[i], i, true)}
                  onClick={() => {
                    setExact(metric === i && !exact);
                    select(i);
                    if (i < 2) cost(i === 0);
                  }}
                >
                  {m}
                  <strong className={metric === i && exact ? "precise" : ""}>
                    {metric === i && exact ? (
                      format(stats.totals[i], i, true)
                    ) : (
                      <Figure value={display(stats.totals[i], i)} />
                    )}
                  </strong>
                </button>
              ))}
            </div>
          ) : (
            <RecentFigures
              key={scope}
              selection={report!.fingerprint}
              totals={stats.totals}
              empty={empty}
              metric={metric}
              cny={cny}
              chinese={chinese}
              choose={(i) => {
                if (i === metric && i === 0) yuan(!cny);
                if (i === metric && i === 1) wan(!chinese);
                if (!preview)
                  localStorage.setItem(
                    "recentUsageMetric",
                    JSON.stringify(metrics[i]),
                  );
                select(i);
                if (i < 2) cost(i === 0);
              }}
            />
          )}
          {filters.model && <small>活跃时长和 AI 工时不按模型过滤</small>}
          {metric === 3 && !data.activity ? (
            <p>未能读取活跃时长</p>
          ) : !classic &&
            (metric === 3 ? data.activity?.activeSeconds === 0 : empty) ? (
            <div className="chart-empty">暂无数据</div>
          ) : (
            <Chart
              loading={!!retaining}
              now={report!.now}
              cny={cny}
              chinese={chinese}
              key={metric}
              span={report!.span}
              rolling={report!.period === "24H"}
              since={data.activity?.since}
              display={display}
              classic={classic}
              points={stats.points}
              hourly={report!.span.hourly}
              index={metric}
            />
          )}
          <details>
            <summary>详情</summary>
            {!classic ? (
              <div className="work-summary">
                <span>AI 工时</span>
                <b>
                  {data.activity ? duration(data.activity.workSeconds) : "—"}
                </b>
                {data.activity?.parallel != null && (
                  <>
                    <span>平均并行</span>
                    <b>{data.activity.parallel.toFixed(1)}</b>
                  </>
                )}
              </div>
            ) : (
              data.activity && (
                <p>
                  AI 工时 {format(data.activity.workSeconds, 3, true)}　平均并行{" "}
                  {data.activity.parallel?.toFixed(1) ?? "—"}
                </p>
              )
            )}
            <nav>
              <button aria-pressed={!byCost} onClick={() => cost(false)}>
                Token
              </button>
              <button aria-pressed={byCost} onClick={() => cost(true)}>
                费用
              </button>
            </nav>
            <div className="detail-grid">
              {(
                ["model", "tokens", "hostname", "source", "project"] as const
              ).map((d) => {
                if (d === "tokens")
                  return (
                    <Distribution
                      key={d}
                      title="Token 构成"
                      rows={[
                        "输入（含缓存写入）",
                        "输出",
                        "推理",
                        "缓存读取",
                      ].map((n, i) => [n, stats.tokens[i]])}
                    />
                  );
                const rows = [...(byCost ? stats.costs : stats.groups).get(d)!];
                const display = (id: string) =>
                  d === "model" ? id : name(d, id);
                return (
                  <Distribution
                    key={d}
                    title={dimensions[d] + "分布"}
                    cost={byCost}
                    rows={rows.map(([id, n]) => [display(id), n])}
                    select={(v) => {
                      const ids =
                        d === "model"
                          ? [
                              ...new Set(
                                data.buckets
                                  .filter((b) => name(d, b.model) === v)
                                  .map((b) => b.model),
                              ),
                            ]
                          : rows
                              .filter(([id]) => display(id) === v)
                              .map(([id]) => id);
                      change({
                        ...manual,
                        [d]: ids.length === 1 ? ids[0] : ids,
                      });
                    }}
                  />
                );
              })}
            </div>
          </details>
        </div>
      ) : classic ? (
        !error && <p>读取用量中…</p>
      ) : (
        <div className="pending-usage" aria-busy={!error}>
          <div>
            {metrics.map((m) => (
              <div key={m}>
                {m}
                {error ? <strong>—</strong> : <span />}
              </div>
            ))}
          </div>
          <div role="status">
            {!error && (
              <>
                <span className="quota-spin" />
                加载中
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
