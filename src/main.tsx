import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { available, parseSummary, type Local } from "./summary";
import logo from "../icon.svg?no-inline";
import "./style.css";

function stamp(date: string | number) {
  return new Date(date).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function App() {
  const [days, setDays] = useState(1);
  const [tick, refresh] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [local, setLocal] = useState<Local>();
  const [report, setReport] = useState<ReturnType<typeof parseSummary>>();
  const [error, setError] = useState("");
  const [auto, setAuto] = useState<boolean>();
  const [autoError, setAutoError] = useState(false);
  function startup(enabled?: boolean) {
    setAutoError(false);
    invoke<boolean>("autostart", { enabled })
      .then(setAuto)
      .catch(() => setAutoError(true));
  }
  useEffect(() => {
    startup();
    const timer = setInterval(() => setNow(Date.now()), 15000);
    const poll = setInterval(() => refresh((n) => n + 1), 300000);
    return () => {
      clearInterval(timer);
      clearInterval(poll);
    };
  }, []);
  useEffect(() => {
    let active = true;
    setNow(Date.now());
    setError("");
    setReport(undefined);
    invoke<Local>("local_status")
      .then((v) => {
        if (active) setLocal(v);
      })
      .catch(() => {
        if (active) setLocal(undefined);
      });
    invoke<string>("usage", { days })
      .then(parseSummary)
      .then((v) => {
        if (active) setReport(v);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [days, tick]);
  const quota = local?.quota;
  const busy = !error && report === undefined;
  return (
    <main>
      <header>
        <img width="38" src={logo} />
        <h1>Vibe Usage</h1>
        <button
          className="refresh"
          disabled={busy}
          onClick={() => refresh(tick + 1)}
          aria-label="刷新用量与额度"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6" />
          </svg>
          {busy ? "读取中" : "刷新"}
        </button>
      </header>
      <section className="quota">
        <div className="row">
          <h2>Codex 剩余额度</h2>
          <small>{quota && stamp(quota.at) + " 快照"}</small>
        </div>
        {quota ? (
          quota.windows.map((w) => {
            const valid = available(quota.at, w, now);
            const label =
              w.minutes === 10080
                ? "每周"
                : w.minutes % 60 === 0
                  ? w.minutes / 60 + " 小时"
                  : w.minutes + " 分钟";
            return (
              <div key={w.minutes} className="limit">
                <div className="row">
                  <span>{label}</span>
                  <b>{valid ? Math.round(w.remaining) + "%" : "已过期"}</b>
                  <small>
                    {valid
                      ? stamp(w.reset * 1000) + " 重置"
                      : "等待新的用量记录"}
                  </small>
                </div>
                {valid && <progress max={100} value={w.remaining} />}
              </div>
            );
          })
        ) : (
          <p>未找到本机 Codex 额度快照</p>
        )}
      </section>
      <div className="row range">
        <h2>用量概览</h2>
        <nav>
          {[1, 7, 30].map((n) => (
            <button
              key={n}
              aria-pressed={days === n}
              onClick={() => setDays(n)}
            >
              {n === 1 ? "今天" : n + " 天"}
            </button>
          ))}
        </nav>
      </div>
      {report ? (
        <>
          <section className="metrics">
            {[
              ["预估费用", "$" + report.cost],
              ["Token", report.tokens],
              ["活跃时长", report.hours + " h"],
              ["会话", report.sessions],
            ].map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <strong>{v}</strong>
              </div>
            ))}
          </section>
          <h2>工具分布</h2>
          {report.tools.map((t) => (
            <div className="tool" key={t.name}>
              <div className="row">
                <span>{t.name}</span>
                <small>{t.tokens} tokens</small>
                <b>{t.cost}</b>
              </div>
              <progress
                max={100}
                value={t.share}
                title={"费用占比 " + t.share + "%"}
              />
            </div>
          ))}
        </>
      ) : (
        <p role="status">
          {error || (busy ? "正在读取 CLI 用量…" : "这段时间暂无用量记录")}
        </p>
      )}
      <footer>
        <small>
          {local?.sync
            ? (local.ok ? "最近同步 " : "同步失败 ") + stamp(local.sync)
            : "暂无同步记录"}
          {local?.version ? " · CLI " + local.version : ""}
        </small>
        <label>
          <input
            type="checkbox"
            checked={auto ?? false}
            disabled={auto === undefined}
            onChange={(e) => startup(e.target.checked)}
          />
          开机自启
        </label>
      </footer>
      {autoError && <p>无法访问自启动设置，请检查用户目录权限。</p>}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
