import { QuotaReads } from "./quotaReads";
import { QuotaFold, useQuotaPopover } from "./QuotaFold";
import { watchedSkin, type SkinRead } from "./packages";
import { applySkin, loadSkin } from "./activeSkin";
import {
  codexPlan,
  classicRows,
  alertFor,
  pace,
  quotaAge,
  quotaMessage,
} from "./pace";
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
import "./panel.css";
import { glyphs } from "./glyphs";
import { Library } from "./Library";
import { example } from "./Skin";

const settingWindow = getCurrentWebviewWindow().label === "settings";
const pages = [
  "通用",
  "外观",
  "订阅配额",
  "用量来源",
  "数据同步",
  "关于",
  "数据目录",
];
function Logo({ id }: { id: string }) {
  return (
    <i title={names[id]}>
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="currentColor"
        fillRule="evenodd"
        aria-hidden="true"
      >
        {glyphs[id]?.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </svg>
    </i>
  );
}
function relative(value: string) {
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60000);
  return minutes < 1
    ? "刚刚"
    : minutes < 60
      ? minutes + " 分钟前"
      : minutes < 1440
        ? Math.floor(minutes / 60) + " 小时前"
        : stamp(value);
}
type Snapshot = {
  plan?: string;
  at: string;
  windows: { remaining: number; minutes: number; reset: number }[];
};
function Meter({
  classic,
  active,
  id,
  q,
  choose,
  repair,
  used,
}: {
  id: string;
  classic: boolean;
  active: boolean;
  q?: Quota;
  choose: () => void;
  repair: () => void;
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
  const alert = alertFor(q);
  const high = alert.tone !== "neutral";
  const [above, flip] = useState(false);
  const popover = useQuotaPopover(!classic);
  const age = quotaAge(q);
  const badge = q?.pauseReason
    ? "暂停读取"
    : stale
      ? "数据已过期"
      : high
        ? alert.tone === "red"
          ? "快用完"
          : "偏快"
        : age?.old
          ? "显示上次读取的额度"
          : q?.source === "local"
            ? "本地快照"
            : "";
  const credits =
    id === "codex" && q?.source === "live" && !stale && q.status === "ok"
      ? q.resetCreditsCount
      : undefined;
  const info = quotaMessage(q);
  const canRepair = q && !q.pauseReason && (!q.meters.length || stale);
  const repairLabel =
    id === "cursor" || id === "zcode" ? "前往订阅设置" : "重新读取";
  const [showAll, fold] = useState(false);
  const primary: ReturnType<typeof classicRows> = classic
    ? classicRows(q)
    : (q?.meters.filter((m) => m.id !== "on-demand") ?? []);
  const [anchor, position] = useState({ left: 0, top: 0 });
  function locate(el: HTMLElement) {
    if (!classic) return;
    const rect = el.getBoundingClientRect();
    const above = rect.top - 44 > innerHeight - rect.bottom - 36;
    flip(above);
    position({
      left: Math.min(innerWidth - 292, Math.max(12, rect.left)),
      top: above ? rect.top : rect.bottom,
    });
  }
  return (
    <div
      onMouseEnter={(e) => {
        locate(e.currentTarget);
      }}
      onFocus={(e) => locate(e.currentTarget)}
      onMouseLeave={() => set(false)}
      id={"card-" + id}
      className={"provider" + (active ? " chosen" : "")}
    >
      <div className="row">
        <button className="brand" onClick={choose} title={"筛选 " + names[id]}>
          <Logo id={id} />
          {names[id]}
          {classic && !!credits && (
            <span className="reset-credits">重置券 ×{credits}</span>
          )}
          {classic && q?.refreshing && (
            <span className="quota-spin" aria-label="正在读取额度" />
          )}
          {classic && q?.planLabel && (
            <span className="plan-label" title={q.planLabel}>
              {q.planLabel}
            </span>
          )}
          {!classic && badge && (
            <small
              className={
                "badge " + (high && !q?.pauseReason ? alert.tone : "muted")
              }
              title={badge}
            >
              {q?.pauseReason ? "Ⅱ" : high || age?.old ? "!" : "◷"}
            </small>
          )}
        </button>
        <button
          className="meters"
          onClick={choose}
          aria-pressed={active}
          title={at ? "读取时间 " + stamp(at) : info}
        >
          {primary?.length ? (
            primary
              .slice(0, classic ? (showAll ? primary.length : 3) : 2)
              .map((m, i) => {
                if (m.placeholder)
                  return (
                    <span className="meter row" key={i}>
                      <small>{m.label}</small>
                      <small>{m.placeholder}</small>
                    </span>
                  );
                const expired =
                  stale ||
                  (!!m.resetsAt && Date.parse(m.resetsAt) <= Date.now());
                const target = pace(m).expected;
                const expected =
                  target === undefined
                    ? undefined
                    : used
                      ? target
                      : 100 - target;
                const left = Math.min(
                  100,
                  Math.max(0, used ? m.utilization : 100 - m.utilization),
                );
                return (
                  <span className="meter" key={i}>
                    <span className="row">
                      <small>{m.label === "Month" ? "mo" : m.label}</small>
                      {expired ? "已过期" : Math.round(left) + "%"}
                    </span>
                    <span className="bar">
                      <span style={{ width: (expired ? 0 : left) + "%" }} />
                    </span>
                    {!expired && expected !== undefined && (
                      <span
                        className="marker"
                        style={{ left: expected + "%" }}
                      />
                    )}
                  </span>
                );
              })
          ) : (
            <small>{info}</small>
          )}
        </button>
        {!classic && canRepair && (
          <button className="quota-repair" onClick={repair}>
            {repairLabel} ›
          </button>
        )}
      </div>
      {classic && primary.length > 3 && (
        <button
          className="fold-meters"
          aria-expanded={showAll}
          onClick={() => fold(!showAll)}
        >
          {showAll ? "收起" : "另有 " + (primary.length - 3) + " 项"}
        </button>
      )}
      <button
        className="expand"
        aria-label="额度详情"
        onClick={() => set(!expanded)}
      >
        ›
      </button>
      <div
        ref={popover}
        role="tooltip"
        style={
          classic
            ? { ...anchor, transform: above ? "translateY(-100%)" : "none" }
            : undefined
        }
        className={
          "tooltip" + (expanded ? " pinned" : "") + (above ? " above" : "")
        }
      >
        <p>
          {!classic && (
            <span className="row quota-heading">
              <span>
                {names[id]} {q?.planLabel}
              </span>
              {!!credits && <span>重置券 {credits} 张</span>}
            </span>
          )}
          {classic && (
            <>
              {at && stamp(at)} {q?.source === "local" ? "本地快照" : ""}{" "}
            </>
          )}
          {!!q?.meters.length && (
            <span className="quota-list">
              {q?.meters.map((m, i) => (
                <span className="quota-detail" key={i}>
                  <span className="row">
                    <span>{m.label === "Month" ? "mo" : m.label}</span>{" "}
                    <span className="quota-percent">
                      {(m.resetsAt && Date.parse(m.resetsAt) <= Date.now()) ||
                      stale
                        ? "已过期"
                        : Math.round(
                            used ? m.utilization : 100 - m.utilization,
                          ) + "%"}
                    </span>
                    <span>{m.resetsAt && stamp(m.resetsAt) + " 重置"}</span>
                  </span>
                  {!stale && pace(m).comment && (
                    <small>{pace(m).comment}</small>
                  )}
                  {!stale &&
                    m.breakdown?.map((part) => (
                      <small key={part.label} className="row">
                        {part.label}
                        <span>已用 {Math.round(part.utilization)}%</span>
                      </small>
                    ))}
                </span>
              ))}
            </span>
          )}
          {q?.extraUsage?.enabled && (
            <span className="row">
              按量付费
              <span>
                {q.extraUsage.spend.toFixed(2)}
                {q.extraUsage.limit > 0
                  ? " / " + q.extraUsage.limit.toFixed(2)
                  : ""}
              </span>
            </span>
          )}
          {alert.comment && (
            <span className={"row " + alert.tone}>{alert.comment}</span>
          )}
          {q?.meters.length ? (classic || !age ? q.message : null) : info}
          {!classic && at && (
            <span className="quota-note">{age?.note ?? stamp(at)}</span>
          )}
          {classic && canRepair && (
            <button onClick={repair}>{repairLabel}</button>
          )}
        </p>
      </div>
    </div>
  );
}
function Notices() {
  const [text, set] = useState("");
  useEffect(() => {
    Promise.all(
      ["VibeCafe-LICENSE.txt", "ThirdPartyNotices.txt"].map(async (name) =>
        (await fetch("/" + name)).text(),
      ),
    )
      .then((v) => set(v.join("\n")))
      .catch(() => set("许可文件读取失败"));
  }, []);
  return <pre>{text}</pre>;
}
function App() {
  const [status, setStatus] = useState<Status>(),
    [quotas, setQuotas] = useState<Record<string, Quota>>({});
  const settings = settingWindow;
  const [page, navigate] = useState(Number(location.hash.slice(1)) || 0);
  const [dock, setDock] = useState(() => preference("dock", true));
  const [region, setRegion] = useState("bigmodel"),
    [key, setKey] = useState("");
  const [reset, askReset] = useState(false);
  function setSettings(open: boolean, index = 0) {
    if (open && settings) navigate(index);
    else if (open) void call("settings", index).catch((e) => fail(String(e)));
    else if (settings) void call("closeSettings");
  }
  const [auto, setAuto] = useState<boolean>(),
    [theme, setTheme] = useState(() => preference("theme", "system"));
  const [order, reorder] = useState<string[]>(() =>
    preference("order", Object.keys(names)),
  );
  const [choices, pick] = useState<Record<string, boolean>>(() =>
    preference("choices", {}),
  );
  const [subscription, selectSubscription] = useState("");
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
  const [draft, setDraft] = useState(skin);
  const dirty = useRef(false);
  const edit = (html: string) => {
    dirty.current = true;
    setDraft(html);
  };
  const [watch, follow] = useState(false);
  const [followId, setFollowId] = useState("");
  useEffect(() => {
    let latest = 0;
    const load = () => {
      const n = ++latest;
      loadSkin()
        .then(({ html, followId }) => {
          if (n !== latest) return;
          setFollowId(followId);
          setSkin(html);
          if (settings && !dirty.current) setDraft(html);
        })
        .catch(() => fail("无法载入皮肤"));
    };
    load();
    const receive = (e: StorageEvent) => {
      if (e.key === "skinRevision") load();
    };
    window.addEventListener("storage", receive);
    return () => {
      latest++;
      window.removeEventListener("storage", receive);
    };
  }, []);
  useEffect(() => {
    if (settings || !followId) return;
    const warning =
      "无法更新皮肤，已保留上次内容。请检查文件，或在外观设置中重新选择。";
    let stopped = false,
      reading = false,
      warned = false;
    const refresh = async () => {
      if (stopped || reading) return;
      reading = true;
      try {
        const html = await watchedSkin(
          await call<SkinRead>("activeSkin", followId),
        );
        if (stopped || !html) return;
        const changed = await applySkin(html, followId, true);
        if (stopped) return;
        if (changed) setSkin(html);
        if (warned) fail((previous) => (previous === warning ? "" : previous));
        warned = false;
      } catch {
        if (!stopped && !warned) {
          fail(warning);
          warned = true;
        }
      } finally {
        reading = false;
      }
    };
    void refresh();
    const timer = setInterval(refresh, 1200);
    return () => {
      stopped = true;
      if (warned) fail((previous) => (previous === warning ? "" : previous));
      clearInterval(timer);
    };
  }, [followId]);
  async function activate(html: string, tracking = watch) {
    try {
      const id = html && tracking ? crypto.randomUUID() : "";
      await call("followSkin", id || false);
      await applySkin(html, id);
      setFollowId(id);
      setSkin(html);
      if (html) setSettings(false);
      else {
        dirty.current = false;
        setDraft("");
        follow(false);
      }
    } catch {
      fail("无法应用皮肤，请检查文件与存储空间");
    }
  }
  const [claudeLive, setClaudeLive] = useState(() =>
    preference("claudeLive", false),
  );
  const [tab, setTab] = useState(() =>
    preference<string>("selectedQuotaTab", ""),
  );
  const [live, setLive] = useState(() => preference("live", false));
  const [tray, setTray] = useState(() => preference("tray", [false, false]));
  const [showQuotaSection, setShowQuotaSection] = useState(() =>
    preference("showQuotaSection", true),
  );
  const [used, setUsed] = useState(() => preference("used", false));
  const account = useRef("");
  const linkedRef = useRef(false);
  const seq = useRef(0);
  const enabled = (id: string, s = status) =>
    choices[id] ??
    (id === "codex"
      ? !!quotas.codex
      : id === "claude"
        ? !!s?.claude
        : id !== "antigravity" &&
          !!s?.products.find((p) => p.id === id)?.detected);
  const selected = order.filter((id) => enabled(id));
  const activeTab = selected.includes(tab) ? tab : selected[0];
  const tabs = [...selected, ...order.filter((id) => !enabled(id))];
  const strip = useRef<HTMLDivElement>(null);
  const scrollTarget = useRef(false);
  function revealCard(id: string, animate: boolean) {
    const row = strip.current;
    const card = document.getElementById("card-" + id);
    if (!row || !card) return;
    scrollTarget.current = true;
    row.scrollTo({
      left:
        row.scrollLeft +
        card.getBoundingClientRect().left -
        row.getBoundingClientRect().left,
      behavior:
        animate && !matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "smooth"
          : "instant",
    });
  }
  const productOrder = selected.join(",");
  useEffect(() => {
    if (!classic || settings || !status || !activeTab) return;
    if (tab !== activeTab) setTab(activeTab);
    revealCard(activeTab, false);
  }, [classic, settings, !!status, productOrder]);
  useEffect(() => {
    if (classic && !settings && tab && tab === activeTab)
      localStorage.setItem("selectedQuotaTab", JSON.stringify(tab));
  }, [tab, activeTab, classic, settings]);
  function dropTab(from: string, before?: string) {
    if (!tabs.includes(from) || from === before) return;
    const next = tabs.filter((id) => id !== from);
    const position = before
      ? next.indexOf(before)
      : enabled(from)
        ? selected.length - 1
        : next.length;
    next.splice(position, 0, from);
    reorder(next);
    localStorage.setItem("order", JSON.stringify(next));
  }
  const focused =
    showQuotaSection &&
    !classic &&
    selected.length > 1 &&
    selected.includes(subscription)
      ? subscription
      : "";
  useEffect(() => {
    if (subscription && !focused) selectSubscription("");
  }, [subscription, focused]);
  const [refreshing, refresh] = useState<string[]>([]);
  const reads = useRef(new QuotaReads());
  async function load(only?: string, manual = true) {
    // A row retry must not invalidate other products still in flight.
    const n = only ? seq.current : ++seq.current;
    if (manual && !only) refresh(selected);
    try {
      await readQuotas(n, manual, only);
    } finally {
      if (seq.current === n && !only) refresh([]);
    }
  }
  async function readQuotas(n: number, manual: boolean, only?: string) {
    const visible =
      settings ||
      ((showQuotaSection || !!skin) &&
        (manual || (await call<boolean>("panelVisible"))));
    if (n !== seq.current) return;
    const [s, snapshot] = await Promise.all([
      call<Status>("status", { skipQuotas: !visible }),
      visible ? invoke<Snapshot | null>("local_status") : null,
    ]);
    if (n !== seq.current) return;
    if (account.current && account.current !== s.scope) {
      if (only) return load();
      reads.current = new QuotaReads();
      change({});
      selectSubscription("");
      setQuotas({});
      show("");
    }
    account.current = s.scope;
    linkedRef.current = s.linked;
    setStatus(s);
    if (!s.linked && !settings) void call("title", "");
    if (!visible) {
      if (!showQuotaSection && !skin) setQuotas({});
      return;
    }
    const local: Record<string, Quota> = {};
    if (snapshot)
      local.codex = {
        id: "codex",
        planLabel: codexPlan(snapshot.plan),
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
    if (settings && (page !== 1 || (!showQuotaSection && !skin))) {
      setQuotas(local);
      return;
    }
    const ids = [
      ...["codex", "claude"].filter((id) => choices[id] ?? !!local[id]),
      ...s.products.filter((x) => enabled(x.id, s)).map((x) => x.id),
    ].filter((id) => !only || only === id);
    refresh((active) => (only ? [...new Set([...active, ...ids])] : ids));
    if (!only)
      setQuotas((prev) =>
        Object.fromEntries(ids.map((id) => [id, prev[id] ?? local[id]])),
      );
    await Promise.all(
      ids.map(async (id) => {
        const native = id === "codex" || id === "claude";
        const fetch = async (): Promise<Quota> => {
          if (!native) {
            const result = (await call<Quota[]>("quota", [id])).find(
              (q) => q.id === id,
            );
            if (!result) throw new Error("读取额度失败");
            return result;
          }
          const current = await call<Quota | null>(id).catch(() => null);
          if (current)
            return id === "codex"
              ? { ...current, planLabel: codexPlan(current.planLabel) }
              : current;
          if (local[id])
            return {
              ...local[id],
              message: "实时查询不可用，显示最近快照",
              liveFailed: true,
            };
          return {
            id,
            source: "",
            status: "missing",
            meters: [],
            fetchedAt: "",
            message: "未获取额度，请检查客户端登录",
          };
        };
        const value =
          native && !(id === "codex" ? live : claudeLive)
            ? local[id]
            : await reads.current.read(id, manual, fetch).catch(() => ({
                id,
                source: "",
                status: "unavailable",
                meters: [],
                fetchedAt: "",
                message: "读取额度失败",
              }));
        if (n !== seq.current) return;
        setQuotas((prev) => ({ ...prev, [id]: value }));
        refresh((active) => active.filter((item) => item !== id));
      }),
    );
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
      if (action === "reset" || action === "credential") {
        await call(action, payload);
        setKey("");
        askReset(false);
        await load();
        localStorage.setItem("reload", String(Date.now()));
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
      if (
        settings &&
        ["auto", "takeover", "restore", "sync", "check", "cursor"].includes(
          action,
        )
      )
        localStorage.setItem("reload", String(Date.now()));
      setBusy("");
    }
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (!settings) return;
    for (const [key, v] of Object.entries({
      theme,
      order,
      choices,
      classic,
      live,
      claudeLive,
      showQuotaSection,
      tray,
      used,
    }))
      localStorage.setItem(key, JSON.stringify(v));
  }, [
    theme,
    order,
    choices,
    classic,
    live,
    claudeLive,
    showQuotaSection,
    tray,
    used,
  ]);
  useEffect(() => {
    if (!settings) void call("dock", preference("dock", true)).catch(() => {});
    invoke<boolean>("autostart")
      .then(setAuto)
      .catch(() => fail("无法读取自启设置"));
  }, []);
  useEffect(() => {
    const update = () => load(undefined, false).catch((e) => fail(String(e)));
    update();
    // Background usage updates must neither start nor supersede a quota read.
    const updateUsage = async () => {
      bump((x) => x + 1);
      const n = seq.current;
      try {
        const next = await call<Status>("status", { skipQuotas: true });
        if (seq.current !== n) return;
        if (next.scope !== account.current) return update();
        setStatus((prev) => ({ ...next, claude: prev?.claude }));
      } catch (e) {
        fail(String(e));
      }
    };
    const timer = setInterval(updateUsage, 300000);
    const opened = listen("panel-open", () => {
      if (!settings) update();
      selectSubscription("");
      if (!settings)
        document
          .querySelectorAll("details[open]")
          .forEach((el) => el.removeAttribute("open"));
    });
    const synced = listen("synced", updateUsage);
    const native = listen("native", () => {
      setSkin("");
      setFollowId("");
      follow(false);
      if (!settings) void applySkin("").catch(() => fail("恢复失败"));
    });
    const hide = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !settings) void call("hide");
    };
    window.addEventListener("keydown", hide);
    const unlisten = listen("sync", () => {
      if (settings) return;
      if (linkedRef.current) void act("sync");
      else setSettings(false);
    });
    return () => {
      clearInterval(timer);
      void opened.then((f) => f());
      void synced.then((f) => f());
      window.removeEventListener("keydown", hide);
      void native.then((f) => f());
      void unlisten.then((f) => f());
    };
  }, [choices, live, claudeLive, page, showQuotaSection, !!skin]);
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
          localStorage.setItem("reload", String(Date.now()));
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
  useEffect(() => {
    if (settings) {
      const refresh = (e: StorageEvent) => {
        if (e.key === "order") reorder(preference("order", Object.keys(names)));
      };
      window.addEventListener("storage", refresh);
      return () => window.removeEventListener("storage", refresh);
    }
    function read() {
      setTheme(preference("theme", "system"));
      style(preference("classic", false));
      setLive(preference("live", false));
      setClaudeLive(preference("claudeLive", false));

      setTray(preference("tray", [false, false]));
      setShowQuotaSection(preference("showQuotaSection", true));
      setUsed(preference("used", false));
      reorder(preference("order", Object.keys(names)));
      pick(preference("choices", {}));
    }
    let timer = 0;
    const refresh = (e: StorageEvent) => {
      if (
        !e.key ||
        ![
          "theme",
          "order",
          "choices",
          "classic",
          "live",
          "claudeLive",
          "showQuotaSection",

          "tray",
          "used",
          "reload",
        ].includes(e.key)
      )
        return;
      if (e.key === "reload") {
        ++seq.current;
        reads.current = new QuotaReads();
        setQuotas({});
      }
      clearTimeout(timer);
      timer = window.setTimeout(read, 80);
    };
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    if (!settings) return;
    const off = listen<number>("settings-page", (e) => navigate(e.payload));
    return () => {
      void off.then((f) => f());
    };
  }, []);
  useEffect(() => {
    if (settings && status) setRegion(status.region || "bigmodel");
  }, [status?.region]);
  const ready = !!status;
  useEffect(() => {
    if (!ready || settings) return;
    const root = document.querySelector("main")!;
    let t = 0;
    const observer = new ResizeObserver(() => {
      clearTimeout(t);
      t = window.setTimeout(() => {
        if (root.querySelector(".skin-host")) return;
        const height = Math.min(
          screen.availHeight - 48,
          Math.ceil(root.getBoundingClientRect().height),
        );
        if (height > 0 && Math.abs(height - innerHeight) > 1)
          void call("fit", { height, width: innerWidth }).catch(() => {});
      }, 130);
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
      clearTimeout(t);
    };
  }, [ready]);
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
  const folded = !classic && selected.length >= 5;
  const renderMeter = (id: string) => (
    <Meter
      classic={classic}
      key={id}
      id={id}
      active={
        classic
          ? filters.source === (id === "claude" ? "claude-code" : id)
          : focused === id
      }
      q={
        quotas[id]
          ? { ...quotas[id], refreshing: refreshing.includes(id) }
          : undefined
      }
      repair={() =>
        id === "cursor" || id === "zcode"
          ? setSettings(true, 2)
          : void act("quotaOnly", id)
      }
      used={used}
      choose={() => {
        if (!classic) {
          if (selected.length > 1) selectSubscription(focused === id ? "" : id);
          return;
        }
        const source = id === "claude" ? "claude-code" : id;
        change({
          ...filters,
          source: filters.source === source ? "" : source,
        });
      }}
    />
  );
  return (
    <main
      className={
        (classic ? "classic " : "") + (settings ? "settings" : "panel")
      }
    >
      <header
        className="row"
        onMouseDown={(e) => {
          if (
            !settings &&
            e.button === 0 &&
            !(e.target as Element).closest("button")
          )
            void call("drag");
        }}
      >
        <b>Vibe Usage</b>
        <nav>
          {!settings && buttons}
          <button onClick={() => setSettings(!settings)}>
            {settings ? "完成" : "设置"}
          </button>
          {!settings && (
            <button
              className="hide"
              title="隐藏面板 (Esc)"
              onClick={() => call("hide")}
            >
              ×
            </button>
          )}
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
          <nav className="pages">
            {[0, 1, 2, 3, 4, 6, 5].map((i) => (
              <button
                key={i}
                aria-pressed={page === i}
                onClick={() => {
                  navigate(i);
                  document.querySelector(".pages-content")?.scrollTo(0, 0);
                }}
              >
                <span aria-hidden="true">
                  {["▣", "◐", "◴", "▥", "⇅", "ⓘ", "□"][i]}
                </span>
                {pages[i]}
              </button>
            ))}
          </nav>
          {ticket && (
            <p>
              请在浏览器中核对验证码 <b>{ticket.code}</b> 并批准链接。
              <button
                onClick={() => {
                  login(undefined);
                  void act("cancel");
                }}
              >
                取消
              </button>
            </p>
          )}
          <div className={"pages-content page-" + page}>
            <section>
              <h2>通用</h2>
              <div className="tray-demo">
                <span>▥</span>
                {tray[0] ? "$44.50" : ""} {tray[1] ? "70.8M" : ""}　◔　周四
                14:32
              </div>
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
                在 Dock 中显示
                <input
                  type="checkbox"
                  checked={dock}
                  onChange={(e) => {
                    setDock(e.target.checked);
                    localStorage.setItem(
                      "dock",
                      JSON.stringify(e.target.checked),
                    );
                    void act("dock", e.target.checked);
                  }}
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
              <h2>外观</h2>
              <label className="row">
                外观
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                >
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
              <h3>自定义网页皮肤</h3>
              <Library
                watch={watch}
                follow={follow}
                draft={draft}
                edit={edit}
                fail={fail}
              />
              <p>
                仅导入可信的 HTML、目录或 ZIP
                皮肤。皮肤能读取用量和订阅额度，不能直接执行桌面命令。
              </p>
              <textarea
                aria-label="皮肤 HTML"
                value={draft}
                maxLength={262144}
                onChange={(e) => {
                  follow(false);
                  edit(e.target.value);
                }}
                placeholder="粘贴 HTML 或载入示例"
              />
              <button
                onClick={() => {
                  follow(false);
                  edit(example);
                }}
              >
                载入示例
              </button>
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
                onClick={() => activate(draft)}
              >
                {watch ? "应用并跟随文件更新" : "应用皮肤"}
              </button>
              {followId && (
                <button onClick={() => activate(skin, false)}>
                  停止跟随并保留当前皮肤
                </button>
              )}
              <button onClick={() => activate("")}>恢复原生面板</button>
            </section>
            <section>
              <h2>订阅配额</h2>
              <p>
                打开面板时自动读取，1
                分钟内复用结果。自定义皮肤仍会读取额度。Codex 和 Claude
                默认使用本机记录，其他产品由官方 CLI 查询。
              </p>
              <label className="row">
                显示订阅配额
                <input
                  type="checkbox"
                  checked={showQuotaSection}
                  onChange={(e) => setShowQuotaSection(e.target.checked)}
                />
              </label>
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
              <details>
                <summary>
                  ZCode · {status.region ? "已配置" : "配置 API Key"}
                </summary>
                <p>密钥保存在系统密钥环，仅供 ZCode 查询额度。</p>
                <select
                  aria-label="区域"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                >
                  <option value="bigmodel">中国大陆 · 智谱</option>
                  <option value="zai">国际 · Z.ai</option>
                </select>
                <input
                  type="password"
                  autoComplete="off"
                  placeholder="API Key"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                />
                <button
                  disabled={!key.trim() || !!busy}
                  onClick={() => act("credential", { region, key })}
                >
                  保存
                </button>
                {status.region && (
                  <button onClick={() => act("credential", { remove: true })}>
                    移除密钥
                  </button>
                )}
              </details>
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
                    <Logo id={id} />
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
            <section>
              {page === 3 && <Sources linked={status.linked} />}
            </section>
            <section>
              <h2>数据同步 · {sync}</h2>
              {!status.linked && !ticket && (
                <button onClick={() => act("login", true)}>
                  登录并链接数据
                </button>
              )}
              {status.linked && (
                <>
                  <p>
                    上传项目名称 ·{" "}
                    {status.project === undefined
                      ? "等待同步"
                      : status.project
                        ? "已开启"
                        : "已关闭"}
                    （最近同步时的服务器设置）
                  </p>
                  <button onClick={() => act("web")}>前往网页版管理</button>
                  {reset ? (
                    <div role="alert">
                      <p>
                        这会解除本机桌面端和官方 CLI
                        的账号链接，停止后续上传。服务器历史和本地会话文件会保留。
                      </p>
                      <button onClick={() => askReset(false)}>取消</button>
                      <button onClick={() => act("reset", status.scope)}>
                        确认解除链接
                      </button>
                    </div>
                  ) : (
                    <button onClick={() => askReset(true)}>重置配置…</button>
                  )}
                </>
              )}
              <p>
                {status.linked ? "已链接" : "未链接"}　{status.server}
              </p>
              {status.linked && (
                <button
                  onClick={() => {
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
              <h2>Vibe Usage Linux 0.5.2</h2>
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
              <details>
                <summary>开源许可</summary>
                <Notices />
              </details>
            </section>
            <section>
              {page === 6 && <Sources directories linked={status.linked} />}
            </section>
          </div>
        </>
      ) : (
        <>
          {showQuotaSection && (
            <section>
              <div className="row">
                <h2>订阅配额{used ? " · 已用" : ""}</h2>
                {(!classic || status.linked) && (
                  <button
                    title="刷新额度与用量"
                    disabled={!!busy}
                    onClick={() => act("refresh")}
                  >
                    {busy ? "读取中…" : "⟳"}
                  </button>
                )}
              </div>
              {classic && (
                <nav className="tabs" aria-label="订阅产品">
                  {activeTab && (
                    <span
                      className="tab-marker"
                      style={{
                        transform:
                          "translateX(" +
                          selected.indexOf(activeTab) * 36 +
                          "px)",
                      }}
                    />
                  )}
                  {tabs.map((id) => (
                    <button
                      key={id}
                      aria-label={names[id]}
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData("text/plain", id)
                      }
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        dropTab(e.dataTransfer.getData("text/plain"), id);
                      }}
                      className={enabled(id) ? "" : "dim"}
                      aria-pressed={activeTab === id}
                      title={
                        names[id] +
                        " · " +
                        (!enabled(id)
                          ? "未启用"
                          : refreshing.includes(id)
                            ? "正在读取…"
                            : quotas[id]?.pauseReason
                              ? "读取已暂停"
                              : quotas[id]?.status === "ok"
                                ? "查看额度"
                                : quotaMessage(quotas[id]))
                      }
                      onClick={() => {
                        if (!enabled(id)) return setSettings(true, 2);
                        setTab(id);
                        revealCard(id, true);
                      }}
                    >
                      <Logo id={id} />
                      {enabled(id) &&
                        !refreshing.includes(id) &&
                        quotas[id] &&
                        (quotas[id].status !== "ok" ||
                          quotas[id].pauseReason) && (
                          <span
                            className="warning-dot"
                            aria-label={
                              quotas[id].pauseReason
                                ? "读取已暂停"
                                : "额度读取异常"
                            }
                          />
                        )}
                    </button>
                  ))}
                  <span
                    className="tab-tail"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      dropTab(e.dataTransfer.getData("text/plain"));
                    }}
                  />
                  <button
                    aria-label="订阅配额设置"
                    onClick={() => setSettings(true, 2)}
                  >
                    ⚙
                  </button>
                </nav>
              )}
              <div
                className="providers"
                ref={strip}
                tabIndex={classic && selected.length > 2 ? 0 : undefined}
                onWheel={() => (scrollTarget.current = false)}
                onPointerDown={() => (scrollTarget.current = false)}
                onKeyDown={() => (scrollTarget.current = false)}
                onScroll={(e) => {
                  if (!classic || scrollTarget.current || selected.length <= 2)
                    return;
                  const el = e.currentTarget;
                  const pos =
                    el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
                      ? selected.length - 1
                      : Math.round(el.scrollLeft / ((el.clientWidth + 8) / 2));
                  if (selected[pos]) setTab(selected[pos]);
                }}
              >
                {(folded ? selected.slice(0, 3) : selected).map(renderMeter)}
              </div>
              {!selected.length && (
                <button onClick={() => setSettings(true, 2)}>
                  选择要显示的订阅
                </button>
              )}
              {folded && (
                <>
                  <QuotaFold
                    ids={selected.slice(3)}
                    quotas={quotas}
                    used={used}
                    open={more}
                    toggle={() => expand(!more)}
                  />
                  {more && (
                    <div id="more-quotas" className="more-quotas">
                      {selected.slice(3).map(renderMeter)}
                    </div>
                  )}
                </>
              )}
            </section>
          )}
          {status.linked && !ticket ? (
            <Dashboard
              key={status.scope}
              scope={status.scope}
              subscription={focused}
              clearSubscription={() => selectSubscription("")}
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
                    setSettings(
                      true,
                      (
                        {
                          skins: 1,
                          quotas: 2,
                          sources: 3,
                          directories: 6,
                          sync: 4,
                          about: 5,
                        } as Record<string, number>
                      )[args.page] ?? 0,
                    );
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
              quotas={selected.map((id) =>
                quotas[id]
                  ? { ...quotas[id], refreshing: refreshing.includes(id) }
                  : {
                      id,
                      status: "no_data",
                      refreshing: refreshing.includes(id),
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
              <div className="sign-in">
                {ticket || busy === "login" ? (
                  <>
                    <strong>等待浏览器确认…</strong>
                    <p>浏览器里显示的验证码和下面一样，再点确认。</p>
                    <b>{ticket?.code ?? "···· ····"}</b>
                    {ticket && (
                      <button
                        onClick={() => {
                          login(undefined);
                          void act("cancel");
                        }}
                      >
                        取消，重新开始
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <strong>登录后可以看用量</strong>
                    <p>
                      链接后，CLI 会同步工具、模型、项目名、设备名、Token
                      用量和活动时段至 {status.server}。
                    </p>
                    <button
                      className="accent"
                      disabled={!!busy}
                      onClick={() => act("login")}
                    >
                      登录并链接数据
                    </button>
                  </>
                )}
              </div>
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
                    ? relative(last.endedAt) +
                      (last.result === "success" ? "同步" : " 同步失败")
                    : "立即同步"}
              </button>
            )}
            {classic && showQuotaSection && !status.linked && (
              <button
                title="刷新订阅配额"
                disabled={!!busy}
                onClick={() => act("quotaOnly")}
              >
                {busy === "quotaOnly" ? "读取中…" : "⟳"}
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
    <main className="skin-preview">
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
