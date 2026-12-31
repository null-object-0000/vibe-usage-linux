import type { Quota } from "./api";
type Meter = Quota["meters"][number];
type Tone = "neutral" | "amber" | "red";
type Pace = { tone: Tone; comment: string | null; expected?: number };
const neutral: Pace = { tone: "neutral", comment: null };
const durations: Record<string, number> = {
  "5h": 18000,
  "7d": 604800,
  "1d": 86400,
};
export function pace(m: Meter, now = Date.now()): Pace {
  const left = (Date.parse(m.resetsAt ?? "") - now) / 1000;
  const duration = m.windowSeconds || durations[m.label];
  const used = Math.max(0, Math.min(100, m.utilization));
  const remaining = 100 - used;
  if (
    left <= 0 ||
    !Number.isFinite(used) ||
    ["extra", "on-demand"].includes(m.id ?? "")
  )
    return neutral;
  const fallback: Pace =
    remaining < 10
      ? { tone: "red", comment: remaining === 0 ? "已用完" : "快用完" }
      : neutral;
  if (!Number.isFinite(left) || !(duration > 0)) return fallback;
  const elapsed = Math.max(0, duration - left);
  const expected = (elapsed * 100) / duration;
  if (used === 100 || elapsed < duration * 0.15)
    return { ...fallback, expected };
  const eta = used > 0 ? (remaining * elapsed) / used : Infinity;
  const lag = used - expected;
  const tone =
    left - eta >= 900 && (remaining < 10 || eta <= 3600)
      ? "red"
      : lag > 5
        ? "amber"
        : "neutral";
  const minutes = Math.max(1, Math.round(eta / 60));
  const time =
    minutes < 60
      ? minutes + " 分钟"
      : Math.floor(minutes / 60) +
        " 小时" +
        (minutes % 60 ? " " + (minutes % 60) + " 分钟" : "");
  return {
    tone,
    expected,
    comment:
      lag > 0 ? "按当前速度，约 " + time + "后用完" : "按当前速度可用到重置",
  };
}
export function alertFor(q: Quota | undefined, now = Date.now()): Pace {
  if (
    !q ||
    q.pauseReason ||
    now - Date.parse(q.dataAsOf || q.fetchedAt) > 86400000
  )
    return neutral;
  if (q.emptyReason === "limitReached")
    return { tone: "red", comment: "已用完" };
  const current = q.meters.filter(
    (m) =>
      m.id !== "on-demand" && (!m.resetsAt || Date.parse(m.resetsAt) > now),
  );
  if (current.some((m) => m.utilization >= 100))
    return { tone: "red", comment: "已用完" };
  const alerts = current.map((m) => pace(m, now));
  const tone = alerts.some((a) => a.tone === "red")
    ? "red"
    : alerts.some((a) => a.tone === "amber")
      ? "amber"
      : "neutral";
  const lag = Math.max(
    ...alerts.map((a, i) =>
      a.expected !== undefined && (a.tone === "red" || a.comment)
        ? current[i].utilization - a.expected
        : -Infinity,
    ),
  );
  if (!Number.isFinite(lag))
    return {
      tone,
      comment:
        !current.length && q.meters.some((m) => m.resetsAt) ? "已重置" : null,
    };
  return {
    tone,
    comment:
      tone === "red" && lag <= 0
        ? null
        : tone === "red" || lag > 5
          ? "超额 " + Math.max(1, Math.round(lag)) + "%"
          : lag < -5
            ? "余量 " + Math.round(-lag) + "%"
            : "进度正常",
  };
}
export function quotaMessage(q?: Quota) {
  if (!q) return "正在读取…";
  if (q.pauseReason) return "网络条件不满足，已暂停";
  const map: Record<string, string> = {
    limitReached: "已用完",
    noWindow: "暂无额度窗口",
    notEntitled: "当前套餐不含此额度",
    sessionWithoutPlanLimits: "当前登录方式不提供订阅额度",
    periodEnded: "周期已结束",
    noLocalRecord: "暂无本机记录",
    credentialsMissing: q.id === "zcode" ? "需要 API Key" : "需要登录",
    credentialsRejected: "登录已失效",
    credentialsEncrypted: "需要单独登录",
    credentialsUnreadable: "无法读取登录信息",
    loginRefreshFailed: "登录刷新失败",
    programNotFound: "未安装",
    programOutdated: "请更新客户端",
    programNoAnswer: "没有返回额度",
    internalError: "读取额度失败",
    timedOut: "读取超时",
    unreachable: "无法连接",
    httpStatus: "接口错误 " + (q.httpStatus ?? ""),
    unrecognizedResponse: "数据异常",
    localRecordUnreadable: "无法读取本地记录",
  };
  return (
    map[q.failureReason ?? q.emptyReason ?? ""] ?? q.message ?? "暂无可用记录"
  );
}
export function remainder(items: (Quota | undefined)[]) {
  const tones = items.map((q) => alertFor(q).tone);
  const red = tones.filter((t) => t === "red").length,
    amber = tones.filter((t) => t === "amber").length;
  return (
    [red && red + " 个快用完", amber && amber + " 个超额"]
      .filter(Boolean)
      .join(" · ") ||
    (items.every(
      (q) =>
        q?.meters.length &&
        !q.pauseReason &&
        Date.now() - Date.parse(q.dataAsOf || q.fetchedAt) < 86400000 &&
        q.meters.some(
          (m) => !m.resetsAt || Date.parse(m.resetsAt) > Date.now(),
        ),
    )
      ? "都正常"
      : "")
  );
}

export function codexPlan(raw?: string) {
  if (!raw) return undefined;
  return raw.toLowerCase() === "self_serve_business_prolite"
    ? "Business ProLite"
    : raw[0].toUpperCase() + raw.slice(1);
}

export function classicRows(q?: Quota) {
  const rows: (Meter & { placeholder?: string })[] = [...(q?.meters ?? [])];
  if (!q) return rows;
  const plan = q.planLabel?.toLowerCase() ?? "";
  if (
    q.id === "codex" &&
    q.status === "ok" &&
    rows.some((m) => m.label === "7d") &&
    !rows.some((m) => m.label === "5h") &&
    ["plus", "pro", "prolite", "business", "business prolite"].includes(plan)
  ) {
    rows.unshift({
      label: "5h",
      utilization: 0,
      placeholder: ["pro", "prolite"].includes(plan)
        ? "不限额"
        : "近 5 小时无活动",
    });
  }
  const extra = q.extraUsage;
  if (
    extra?.enabled &&
    extra.limit > 0 &&
    !rows.some((m) => m.id === "on-demand" || m.id === "extra")
  )
    rows.push({
      id: "extra",
      label: "额外",
      utilization: (100 * extra.spend) / extra.limit,
    });
  return rows;
}

// The skin interface uses display states, not the CLI's transport statuses.
export function skinReadState(q: Quota) {
  if (q.pauseReason) return "paused";
  if (q.refreshing && q.status !== "ok" && q.emptyReason !== "limitReached")
    return "loading";
  if (q.emptyReason === "nonessentialTrafficDisabled")
    return "organizationPolicy";
  if (q.emptyReason === "sessionWithoutPlanLimits")
    return "nonSubscriptionLogin";
  if (q.status === "ok" || q.status === "disabled") return "normal";
  if (
    q.signIn === "required" ||
    q.status === "missing_credentials" ||
    q.failureReason === "credentialsMissing" ||
    (q.id === "antigravity" && q.failureReason === "credentialsRejected")
  )
    return "needsLogin";
  if (
    q.signIn === "expired" ||
    q.status === "expired_credentials" ||
    q.failureReason === "credentialsRejected" ||
    (q.status === "unauthorized" && !q.failureReason)
  )
    return "loginExpired";
  if (q.status === "no_data" && !q.failureReason) return "normal";
  return "readFailed";
}

export function quotaAge(q?: Quota, now = Date.now()) {
  if (!q?.meters.length || q.status !== "ok") return;
  const failed = q.liveFailed || q.failureReason || q.pauseReason;
  if (!failed && q.source === "live") return;
  const age = now - Date.parse(q.dataAsOf || q.fetchedAt);
  if (!Number.isFinite(age)) return;
  const minutes = Math.floor(age / 60000);
  const when =
    minutes < 1
      ? "刚刚"
      : minutes < 60
        ? minutes + " 分钟前"
        : minutes < 1440
          ? Math.floor(minutes / 60) + " 小时前"
          : Math.floor(minutes / 1440) + " 天前";
  const current = q.meters.some(
    (m) =>
      m.id !== "on-demand" && (!m.resetsAt || Date.parse(m.resetsAt) > now),
  );
  return {
    old: !!failed && current && minutes >= 30 && minutes < 1440,
    note: [
      q.source === "local" ? "本地快照" : "",
      when + "读取",
      failed ? quotaMessage(q) : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
