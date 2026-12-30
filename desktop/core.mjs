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
export function claude(profile) {
  const cache = profile?.cachedUsageUtilization;
  if (
    !cache ||
    (cache.accountUuid &&
      cache.accountUuid !== profile.oauthAccount?.accountUuid)
  )
    return null;
  const meters = Object.entries(cache.utilization ?? {}).flatMap(([key, v]) => {
    if (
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
  for (const item of Array.isArray(cache.utilization?.limits)
    ? cache.utilization.limits
    : []) {
    const label = item?.scope?.model?.display_name;
    if (item?.group !== "weekly" || !label || !Number.isFinite(item.percent))
      continue;
    const reset = new Date(
      typeof item.resets_at === "number"
        ? item.resets_at * 1000
        : item.resets_at,
    );
    if (Number.isFinite(+reset))
      meters.push({
        label,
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
  return (meters.length || extraUsage?.enabled) &&
    Number.isFinite(cache.fetchedAtMs)
    ? {
        id: "claude",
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
