import { createHash } from "node:crypto";
export function query({ from, to, hourly, filters = {} }) {
  if (
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    to < from ||
    to - from >
      Math.max(
        91 * 86400000,
        Date.now() - new Date(2023, 0, 1).getTime() + 86400000,
      ) ||
    (hourly && to - from > 2 * 86400000)
  )
    throw Error("日期范围无效");
  const q = new URLSearchParams({
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  const usage = "/api/usage?" + q;
  q.set("granularity", hourly ? "hour" : "day");
  for (const key of ["source", "hostname", "project"])
    if (Array.isArray(filters[key])) {
      for (const v of filters[key]) q.append(key, v);
    } else if (filters[key]) q.set(key, filters[key]);
  return { usage, activity: "/api/usage/activity?" + q };
}
export function claude(profile, liveAccount, now = Date.now()) {
  const cache = profile?.cachedUsageUtilization;
  if (
    !cache ||
    !Number.isFinite(cache.fetchedAtMs) ||
    cache.fetchedAtMs > now ||
    now - cache.fetchedAtMs > 7 * 86400000 ||
    (cache.accountUuid &&
      cache.accountUuid !== profile.oauthAccount?.accountUuid)
  )
    return null;
  const meters = Object.entries(cache.utilization ?? {}).flatMap(([key, v]) => {
    if (
      ![
        "five_hour",
        "seven_day",
        "seven_day_sonnet",
        "seven_day_opus",
      ].includes(key) ||
      (!liveAccount && Date.parse(v?.resets_at) <= now) ||
      !Number.isFinite(v?.utilization) ||
      !Number.isFinite(Date.parse(v.resets_at))
    )
      return [];
    return [
      {
        label:
          {
            five_hour: "5h",
            seven_day: "7d",
            seven_day_sonnet: "Sonnet",
            seven_day_opus: "Opus",
          }[key] ?? key,
        utilization: v.utilization,
        resetsAt: v.resets_at,
      },
    ];
  });
  if (!liveAccount && !meters.some((m) => ["5h", "7d"].includes(m.label)))
    return null;
  const modelStart = meters.length;
  for (const item of Array.isArray(cache.utilization?.limits)
    ? cache.utilization.limits
    : []) {
    const name = item?.scope?.model?.display_name;
    const label = typeof name === "string" ? name.trim() : "";
    if (item?.group !== "weekly" || !label || !Number.isFinite(item.percent))
      continue;
    const reset = new Date(
      typeof item.resets_at === "number"
        ? item.resets_at * 1000
        : item.resets_at,
    );
    if (+reset > now)
      meters.push({
        label,
        windowSeconds: 604800,
        utilization: item.percent,
        resetsAt: reset.toISOString(),
      });
  }
  const extra = cache.utilization?.extra_usage;
  const spend = Number.isFinite(extra?.used_credits)
    ? extra.used_credits / 100
    : 0;
  const limit = Number.isFinite(extra?.monthly_limit)
    ? extra.monthly_limit / 100
    : 0;
  const extraUsage =
    typeof extra?.is_enabled === "boolean"
      ? {
          enabled: extra.is_enabled,
          spend,
          limit,
          utilization: limit > 0 ? (100 * spend) / limit : null,
        }
      : null;
  const account =
    liveAccount ??
    (cache.accountUuid
      ? {
          email: profile.oauthAccount?.emailAddress,
          organization: profile.oauthAccount?.organizationName,
        }
      : {});
  // The native bridge consumes this metadata before returning to the WebView.
  const identity =
    typeof account.email === "string" && account.email
      ? createHash("sha256")
          .update(JSON.stringify([account.email, account.organization || null]))
          .digest("hex")
      : null;
  return meters.length || extraUsage?.enabled
    ? {
        id: "claude",
        _models: {
          identity,
          observed: cache.fetchedAtMs,
          reported: Object.hasOwn(cache.utilization ?? {}, "limits"),
          start: modelStart,
          resets: meters.slice(modelStart).map((m) => Date.parse(m.resetsAt)),
        },
        extraUsage,
        meters,
        fetchedAt: new Date(cache.fetchedAtMs).toISOString(),
        source: "local",
        status: "ok",
      }
    : null;
}
export function shouldSync({ linked, external, enabled, last, now }) {
  return (
    !!linked &&
    !external &&
    enabled !== false &&
    (!Number.isFinite(last) || now - last >= 1800000 || last > now)
  );
}
