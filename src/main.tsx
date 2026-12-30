import { Sources } from "./Sources";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { createRoot } from "react-dom/client";
import { useEffect, useState, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Dashboard } from "./Dashboard";
import { call, stamp, names, preference, type Status, type Quota } from "./api";
import type { Filters } from "./summary";
import "./style.css";
import { example } from "./Skin";

type Snapshot = {
  at: string;
  windows: { remaining: number; minutes: number; reset: number }[];
};
function Meter({
  id,
  q,
  choose,
  used,
}: {
  id: string;
  q?: Quota;
  choose: () => void;
  used: boolean;
}) {
  const [, clock] = useState(0);
  useEffect(() => {
    const t = setInterval(() => clock((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, []);
  const at = q?.dataAsOf || q?.fetchedAt;
  const stale = at && Date.now() - Date.parse(at) > 86400000;
  const [expanded, set] = useState(false);
  const info = q?.pauseReason
    ? "网络条件不满足，已暂停"
    : q?.message || "暂无可用记录";
  return (
    <div id={"card-" + id} className="provider">
      <div className="row">
        <button className="brand" onClick={choose} title={"筛选 " + names[id]}>
          <i>{names[id].slice(0, 1)}</i>
          {names[id]}
          {q?.source === "local" && <small title="本地快照">◷</small>}
        </button>
        <button
          className="meters"
          onClick={() => set(!expanded)}
          title={at ? "读取时间 " + stamp(at) : info}
        >
          {q?.meters.length ? (
            q.meters.slice(0, 2).map((m, i) => {
              const expired =
                stale || (!!m.resetsAt && Date.parse(m.resetsAt) <= Date.now());
              const left = Math.min(
                100,
                Math.max(0, used ? m.utilization : 100 - m.utilization),
              );
              return (
                <span className="meter" key={i}>
                  <span className="row">
                    <small>{m.label}</small>
                    {expired ? "已过期" : Math.round(left) + "%"}
                  </span>
                  <span className="bar">
                    <span style={{ width: (expired ? 0 : left) + "%" }} />
                  </span>
                </span>
              );
            })
          ) : (
            <small>{info}</small>
          )}
        </button>
      </div>
      {expanded && (
        <p>
          {q?.planLabel} {at && stamp(at)}{" "}
          {q?.source === "local" ? "本地快照" : ""}{" "}
          {q?.meters.map((m, i) => (
            <span className="row" key={i}>
              {m.label}{" "}
              {(m.resetsAt && Date.parse(m.resetsAt) <= Date.now()) || stale
                ? "已过期"
                : Math.round(used ? m.utilization : 100 - m.utilization) + "%"}
              <span>{m.resetsAt && stamp(m.resetsAt) + " 重置"}</span>
            </span>
          ))}
          {q?.meters.length ? q.message : info}
        </p>
      )}
    </div>
  );
}
function App() {
  const [status, setStatus] = useState<Status>(),
    [quotas, setQuotas] = useState<Record<string, Quota>>({});
  const [settings, setSettings] = useState(false),
    [auto, setAuto] = useState<boolean>(),
    [theme, setTheme] = useState(() => preference("theme", "system"));
  const [order, reorder] = useState<string[]>(() =>
    preference("order", Object.keys(names)),
  );
  const [choices, pick] = useState<Record<string, boolean>>(() =>
    preference("choices", {}),
  );
  const [filters, change] = useState<Filters>({}),
    [tick, bump] = useState(0),
    [busy, setBusy] = useState(""),
    [error, fail] = useState("");
  const [ticket, login] = useState<{ code: string; interval: number }>(),
    [confirm, setConfirm] = useState(false),
    [diagnostic, show] = useState("");
  const [more, expand] = useState(false),
    [classic, style] = useState(() => preference("classic", false));
  const [skin, setSkin] = useState(() => preference("skin", ""));
  const [draft, edit] = useState(skin);
  const [claudeLive, setClaudeLive] = useState(() =>
    preference("claudeLive", false),
  );
  const [tab, setTab] = useState("");
  const [live, setLive] = useState(() => preference("live", false));
  const [tray, setTray] = useState(() => preference("tray", [false, false]));
  const [used, setUsed] = useState(() => preference("used", false));
  const linkedRef = useRef(false);
  const seq = useRef(0);
  const enabled = (id: string, s = status) =>
    choices[id] ?? (id === "codex" || (id === "claude" && !!s?.claude));
  const selected = order.filter((id) => enabled(id));
  async function load(only?: string) {
    const n = ++seq.current;
    const [s, snapshot] = await Promise.all([
      call<Status>("status"),
      invoke<Snapshot | null>("local_status"),
    ]);
    if (n !== seq.current) return;
    linkedRef.current = s.linked;
    setStatus(s);
    const local: Record<string, Quota> = {};
    if (snapshot)
      local.codex = {
        id: "codex",
        source: "local",
        status: "ok",
        fetchedAt: snapshot.at,
        meters: snapshot.windows.map((w) => ({
          label: w.minutes === 10080 ? "7d" : w.minutes / 60 + "h",
          utilization: 100 - w.remaining,
          resetsAt: new Date(w.reset * 1000).toISOString(),
        })),
      };
    if (s.claude) local.claude = s.claude;
    if (!only)
      setQuotas((prev) => ({
        ...prev,
        ...local,
        codex: local.codex,
        claude: local.claude,
      }));
    await Promise.all(
      ["codex", "claude"].map(async (id) => {
        if (only && id !== only) return;
        if (!(id === "codex" ? live : claudeLive) || !enabled(id, s)) {
          if (only === id) setQuotas((prev) => ({ ...prev, [id]: local[id] }));
          return;
        }
        const current = await call<Quota | null>(id).catch(() => null);
        if (seq.current !== n) return;
        if (current) local[id] = current;
        else if (local[id]) local[id].message = "实时查询不可用，显示最近快照";
        else
          local[id] = {
            id,
            source: "",
            status: "missing",
            meters: [],
            fetchedAt: "",
            message: "未获取额度，请检查客户端登录",
          };
        setQuotas((prev) => ({ ...prev, [id]: local[id] }));
      }),
    );
    if (seq.current !== n) return;
    const ids = s.products
      .filter((x) => (!only || only === x.id) && enabled(x.id, s))
      .map((x) => x.id);
    if (ids.length) {
      const results = await call<Quota[]>("quota", ids);
      if (seq.current === n)
        setQuotas((prev) => ({
          ...(only ? prev : local),
          ...Object.fromEntries(results.map((q) => [q.id, q])),
        }));
    }
  }
  async function act(action: string, payload: unknown = null) {
    if (busy) return;
    setBusy(action);
    fail("");
    try {
      if (action === "quotaOnly") {
        await load(typeof payload === "string" ? payload : undefined);
        return;
      }
      if (action === "login") login(await call("login", payload));
      else if (action === "doctor")
        show(JSON.stringify(await call("doctor"), null, 2));
      else if (action === "startup")
        setAuto(await invoke("autostart", { enabled: payload }));
      else if (action !== "refresh") await call(action, payload);
      if (
        [
          "sync",
          "refresh",
          "takeover",
          "restore",
          "check",
          "auto",
          "cursor",
        ].includes(action)
      ) {
        bump((x) => x + 1);
        await load();
      }
    } catch (e) {
      fail(String(e));
    } finally {
      setBusy("");
    }
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    for (const [key, v] of Object.entries({
      theme,
      order,
      choices,
      classic,
      live,
      claudeLive,
      skin,
      tray,
      used,
    }))
      localStorage.setItem(key, JSON.stringify(v));
  }, [theme, order, choices, classic, live, claudeLive, skin, tray, used]);
  useEffect(() => {
    invoke<boolean>("autostart")
      .then(setAuto)
      .catch(() => fail("无法读取自启设置"));
  }, []);
  useEffect(() => {
    const update = () => load().catch((e) => fail(String(e)));
    update();
    const timer = setInterval(() => {
      bump((x) => x + 1);
      update();
    }, 300000);
    const unlisten = listen("sync", () => {
      if (linkedRef.current) void act("sync");
      else setSettings(false);
    });
    return () => {
      clearInterval(timer);
      void unlisten.then((f) => f());
    };
  }, [choices, live, claudeLive]);
  useEffect(() => {
    if (!ticket) return;
    let alive = true;
    let timer: number;
    async function poll() {
      try {
        const ok = await call("poll");
        if (!alive) return;
        if (ok) {
          login(undefined);
          await load();
          void act("sync");
        } else timer = window.setTimeout(poll, ticket!.interval * 1000);
      } catch (e) {
        if (alive) {
          fail(String(e));
          login(undefined);
        }
      }
    }
    timer = window.setTimeout(poll, ticket.interval * 1000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [ticket]);
  const last = status?.history.at(-1);
  const sync = status?.external
    ? "CLI 服务"
    : status?.enabled
      ? "桌面端"
      : "已暂停";
  const buttons = (
    <>
      <button onClick={() => act("web")}>网页版 ↗</button>
      <button onClick={() => act("web", "rank")}>排行榜 ↗</button>
    </>
  );
  return (
    <main className={classic ? "classic" : ""}>
      <header className="row">
        <b>Vibe Usage</b>
        <nav>
          {!settings && buttons}
          <button onClick={() => setSettings(!settings)}>
            {settings ? "返回面板" : "设置"}
          </button>
        </nav>
      </header>
      {error && (
        <div className="row error">
          {error}
          <button onClick={() => fail("")}>×</button>
        </div>
      )}
      {!status ? (
        <p>正在准备内置 CLI…</p>
      ) : settings ? (
        <>
          <section>
            <h2>通用</h2>
            <label className="row">
              登录桌面后在托盘启动
              <input
                type="checkbox"
                checked={!!auto}
                disabled={auto === undefined}
                onChange={(e) => act("startup", e.target.checked)}
              />
            </label>
            <label className="row">
              外观
              <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                <option value="system">跟随系统</option>
                <option value="light">浅色</option>
                <option value="dark">深色</option>
              </select>
            </label>
            <label className="row">
              经典卡片布局
              <input
                type="checkbox"
                checked={classic}
                onChange={(e) => style(e.target.checked)}
              />
            </label>
            {["托盘显示费用", "托盘显示 Token"].map((name, i) => (
              <label className="row" key={name}>
                {name}
                <input
                  type="checkbox"
                  checked={tray[i]}
                  onChange={(e) =>
                    setTray(
                      tray.map((x, j) => (i === j ? e.target.checked : x)),
                    )
                  }
                />
              </label>
            ))}
          </section>
          <section>
            <h2>自定义网页皮肤</h2>
            <p>
              仅导入信任的单文件
              HTML。皮肤能读取用量和订阅额度，不能直接执行桌面命令。
            </p>
            <input
              type="file"
              accept=".html,.htm"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 262144) return fail("皮肤不得超过 256 KiB");
                edit(await f.text());
              }}
            />
            <textarea
              aria-label="皮肤 HTML"
              value={draft}
              maxLength={262144}
              onChange={(e) => edit(e.target.value)}
              placeholder="粘贴 HTML 或载入示例"
            />
            <button onClick={() => edit(example)}>载入示例</button>
            <button
              disabled={!draft.trim()}
              onClick={() =>
                act("preview", {
                  html: draft,
                  quotas: selected.map((id) => quotas[id]).filter(Boolean),
                })
              }
            >
              独立预览
            </button>
            <button
              className="accent"
              disabled={!draft.trim()}
              onClick={() => {
                setSkin(draft);
                setSettings(false);
              }}
            >
              应用皮肤
            </button>
            <button
              onClick={() => {
                setSkin("");
                edit("");
              }}
            >
              恢复原生面板
            </button>
          </section>
          <section>
            <h2>订阅配额</h2>
            <p>
              启用后每 5 分钟读取。Codex 和 Claude
              默认使用本机记录，其他产品由官方 CLI 查询。
            </p>
            <label className="row">
              显示已用比例
              <input
                type="checkbox"
                checked={used}
                onChange={(e) => setUsed(e.target.checked)}
              />
            </label>
            <label className="row">
              通过本机 Codex 实时查询，失败时回退快照
              <input
                type="checkbox"
                checked={live}
                onChange={(e) => setLive(e.target.checked)}
              />
            </label>
            <label className="row">
              通过 Claude Code 实时查询，失败时回退快照
              <input
                type="checkbox"
                checked={claudeLive}
                onChange={(e) => {
                  setClaudeLive(e.target.checked);
                  if (e.target.checked) pick({ ...choices, claude: true });
                }}
              />
            </label>
            {order.map((id, i) => (
              <div key={id} className="row setting">
                <label>
                  <input
                    type="checkbox"
                    checked={enabled(id)}
                    onChange={(e) =>
                      pick({ ...choices, [id]: e.target.checked })
                    }
                  />
                  {names[id]}
                </label>
                <small>
                  {(
                    id === "claude"
                      ? status.hasClaude
                      : id === "codex"
                        ? quotas.codex
                        : status.products.find((x) => x.id === id)?.detected
                  )
                    ? "已检测"
                    : ""}
                </small>
                {id === "cursor" && (
                  <button onClick={() => act("cursor")}>登录</button>
                )}
                <nav>
                  {[-1, 1].map((step) => (
                    <button
                      key={step}
                      disabled={!order[i + step]}
                      onClick={() => {
                        const list = [...order];
                        list.splice(i, 1);
                        list.splice(i + step, 0, id);
                        reorder(list);
                      }}
                    >
                      {step === 1 ? "↓" : "↑"}
                    </button>
                  ))}
                </nav>
              </div>
            ))}
          </section>
          <Sources linked={status.linked} />
          <section>
            <h2>数据同步 · {sync}</h2>
            <p>
              {status.linked ? "已链接" : "未链接"}　{status.server}
            </p>
            {status.linked && (
              <button
                onClick={() => {
                  setSettings(false);
                  void act("login", true);
                }}
              >
                重新链接账号
              </button>
            )}
            {status.managed && !status.external && (
              <button onClick={() => act("restore")}>
                恢复并启动 CLI 服务
              </button>
            )}
            {status.external ? (
              <>
                {!confirm ? (
                  <button className="accent" onClick={() => setConfirm(true)}>
                    由桌面端接管…
                  </button>
                ) : (
                  <>
                    <p>
                      将停止并禁用
                      vibe-usage.service。桌面端只在运行时同步，退出后暂停。原
                      CLI 和配置会保留。
                    </p>
                    <button
                      onClick={() => {
                        setConfirm(false);
                        void act("takeover");
                      }}
                    >
                      确认接管
                    </button>
                    <button onClick={() => setConfirm(false)}>取消</button>
                  </>
                )}
              </>
            ) : (
              <label className="row">
                每 30 分钟同步
                <input
                  type="checkbox"
                  checked={status.enabled}
                  onChange={(e) => act("auto", e.target.checked)}
                />
              </label>
            )}
            <details>
              <summary>最近同步记录</summary>
              {[...status.history].reverse().map((h) => (
                <p className="row" key={h.endedAt}>
                  {stamp(h.endedAt)} · {h.cliVersion}
                  <span>
                    {h.result} · {h.durationMs} ms
                  </span>
                </p>
              ))}
            </details>
          </section>
          <section>
            <h2>Vibe Usage Linux 0.4.0</h2>
            <p>
              内置 Node {status.node} · CLI {status.version}
            </p>
            <p>
              {status.check && stamp(status.check)} {status.update}
            </p>
            <button className="accent" onClick={() => act("check", true)}>
              检查 CLI 更新
            </button>{" "}
            <button onClick={() => act("doctor")}>运行诊断</button>
            {busy && <small>处理中…</small>}
            {diagnostic && <pre>{diagnostic}</pre>}
          </section>
        </>
      ) : (
        <>
          <section>
            <div className="row">
              <h2>订阅配额 · {used ? "已用" : "剩余"}</h2>
              <button
                title="刷新额度与用量"
                disabled={!!busy}
                onClick={() => act("refresh")}
              >
                {busy ? "读取中…" : "⟳"}
              </button>
            </div>
            {classic && (
              <nav className="tabs">
                {order.map((id) => (
                  <button
                    key={id}
                    draggable
                    onDragStart={(e) =>
                      e.dataTransfer.setData("text/plain", id)
                    }
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = e.dataTransfer.getData("text/plain");
                      if (!order.includes(from)) return;
                      const next = order.filter((x) => x !== from);
                      next.splice(order.indexOf(id), 0, from);
                      reorder(next);
                    }}
                    className={enabled(id) ? "" : "dim"}
                    aria-pressed={tab === id}
                    onClick={() => {
                      if (!enabled(id)) return setSettings(true);
                      setTab(id);
                      document.getElementById("card-" + id)?.scrollIntoView({
                        behavior: "smooth",
                        block: "nearest",
                        inline: "start",
                      });
                    }}
                  >
                    {names[id]}
                    {enabled(id) && !quotas[id]?.meters.length ? " •" : ""}
                  </button>
                ))}
                <button onClick={() => setSettings(true)}>⚙</button>
              </nav>
            )}
            <div className="providers">
              {(!classic && selected.length >= 5 && !more
                ? selected.slice(0, 3)
                : selected
              ).map((id) => (
                <Meter
                  key={id}
                  id={id}
                  q={quotas[id]}
                  used={used}
                  choose={() => {
                    const source = id === "claude" ? "claude-code" : id;
                    change({
                      ...filters,
                      source: filters.source === source ? "" : source,
                    });
                  }}
                />
              ))}
            </div>
            {!selected.length && (
              <button onClick={() => setSettings(true)}>
                选择要显示的订阅
              </button>
            )}
            {!classic && selected.length >= 5 && (
              <button onClick={() => expand(!more)}>
                {more ? "收起" : "其余 " + (selected.length - 3) + " 个"}
              </button>
            )}
          </section>
          {status.linked && !ticket ? (
            <Dashboard
              used={used}
              sync={{
                state:
                  busy === "sync"
                    ? "syncing"
                    : last && last.result !== "success"
                      ? "failed"
                      : "idle",
                lastSuccessAt:
                  [...status.history]
                    .reverse()
                    .find((h) => h.result === "success")?.endedAt ?? null,
              }}
              onAction={(name, args) => {
                if (busy) return false;
                switch (name) {
                  case "syncUsage":
                    void act("sync");
                    break;
                  case "refreshQuotas":
                    void act(
                      "quotaOnly",
                      args.provider === "claude-code"
                        ? "claude"
                        : args.provider,
                    );
                    break;
                  case "openWeb":
                    void act(
                      "web",
                      args.id === "leaderboard" ? "rank" : "usage",
                    );
                    break;
                  case "openSettings":
                    setSettings(true);
                    requestAnimationFrame(() => {
                      const i =
                        (
                          {
                            skins: 1,
                            quotas: 2,
                            sources: 3,
                            directories: 3,
                            sync: 4,
                            about: 5,
                          } as Record<string, number>
                        )[args.page] ?? 0;
                      document
                        .querySelectorAll("main section")
                        [i]?.scrollIntoView();
                    });
                    break;
                  case "quit":
                    void call("quit");
                    break;
                  default:
                    return false;
                }
                return true;
              }}
              classic={classic}
              skin={skin}
              quotas={selected.map(
                (id) =>
                  quotas[id] ?? {
                    id,
                    status: "no_data",
                    source: "",
                    meters: [],
                    fetchedAt: "",
                  },
              )}
              tray={tray}
              tick={tick}
              filters={filters}
              change={change}
            />
          ) : (
            <section>
              <h2>近期消耗</h2>
              <p>
                链接后，官方 CLI 将同步工具、模型、项目名、设备名、Token
                用量和活跃时间至 {status.server}。
              </p>
              {ticket ? (
                <>
                  <p>
                    请在浏览器核对验证码 <b>{ticket.code}</b> 并批准链接。
                  </p>
                  <button
                    onClick={() => {
                      login(undefined);
                      void act("cancel");
                    }}
                  >
                    取消
                  </button>
                </>
              ) : (
                <button
                  className="accent"
                  disabled={!!busy}
                  onClick={() => act("login")}
                >
                  登录并链接数据
                </button>
              )}
            </section>
          )}
          <footer>
            {status.linked && (
              <button
                disabled={!!busy}
                title={sync + " · 立即上传并刷新"}
                onClick={() => act("sync")}
              >
                ⇅{" "}
                {busy === "sync"
                  ? "正在同步…"
                  : last
                    ? stamp(last.endedAt) +
                      (last.result === "success" ? " 已同步" : " 同步失败")
                    : "立即同步"}
              </button>
            )}
            <button title="退出桌面端" onClick={() => call("quit")}>
              ⏻
            </button>
          </footer>
        </>
      )}
    </main>
  );
}
function Preview() {
  const [draft, set] = useState<{ html: string; quotas: Quota[] }>();
  const [filters, change] = useState<Filters>({});
  useEffect(() => {
    call<{ html: string; quotas: Quota[] }>("previewData").then(set);
  }, []);
  return (
    <main>
      <header>皮肤预览 · 不会修改当前皮肤</header>
      {draft && (
        <Dashboard
          preview
          skin={draft.html}
          quotas={draft.quotas}
          classic={false}
          tick={0}
          tray={[]}
          filters={filters}
          change={change}
        />
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  getCurrentWebviewWindow().label === "preview" ? <Preview /> : <App />,
);
