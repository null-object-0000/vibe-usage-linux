import test from "node:test";
import assert from "node:assert/strict";
import { query, claude, shouldSync } from "../desktop/core.mjs";
test("skips existing services and recent syncs", () => {
  const args = { linked: true, enabled: true, last: 0, now: 1800000 };
  assert.ok(shouldSync(args));
  for (const extra of [
    { external: true },
    { enabled: false },
    { linked: false },
    { last: 1 },
  ])
    assert.equal(shouldSync({ ...args, ...extra }), false);
});
test("checks Claude account and preserves window resets", () => {
  const p = {
    cachedUsageUtilization: {
      fetchedAtMs: Date.now(),
      accountUuid: "a",
      utilization: { five_hour: { utilization: 24, resets_at: "2099-01-01" } },
    },
    oauthAccount: { accountUuid: "b" },
  };
  assert.equal(claude(p), null);
  p.oauthAccount.accountUuid = "a";
  assert.equal(claude(p).meters[0].utilization, 24);
});
test("filters only the activity query and escapes literal plus", () => {
  const q = query({
    from: 0,
    to: 900,
    hourly: true,
    filters: { project: "a+b", hostname: "x&y" },
  });
  assert.match(q.activity, /hostname=x%26y&project=a%2Bb/);
  assert.doesNotMatch(q.usage, /project=/);
});

import { desktopProxy } from "../desktop/proxy.mjs";
test("uses GNOME HTTPS route in desktop sessions without shell variables", () => {
  const env = {};
  const get = (schema, key) =>
    ({
      mode: "manual",
      host: "127.0.0.1",
      port: "7890",
      "ignore-hosts": "['localhost']",
      "use-same-proxy": "true",
    })[key];
  assert.equal(desktopProxy(env, get), true);
  assert.equal(env.HTTPS_PROXY, "http://127.0.0.1:7890");
  assert.equal(
    desktopProxy({}, () => "auto"),
    false,
  );
  assert.equal(
    desktopProxy({ HTTPS_PROXY: "http://localhost:3128" }, () => "auto"),
    true,
  );
});

import { pacRoute } from "../desktop/proxy.mjs";
import { parseReply } from "../src-tauri/runtime/claude.mjs";
test("PAC preserves DIRECT and rejects ambiguous routes or failures", () => {
  const env = {};
  assert.ok(
    pacRoute(
      env,
      ["a"],
      () => "file:///mock",
      () => "direct://",
    ),
  );
  assert.deepEqual(env, {});
  assert.equal(
    pacRoute(
      env,
      ["a", "b"],
      () => "file:///mock",
      (_, url) => url,
    ),
    false,
  );
  assert.equal(
    pacRoute(
      env,
      ["a"],
      () => "file:///mock",
      () => {
        throw Error();
      },
    ),
    false,
  );
  assert.ok(
    pacRoute(
      env,
      ["a"],
      () => "file:///mock",
      () => "http://localhost:3128",
    ),
  );
  assert.equal(env.HTTPS_PROXY, "http://localhost:3128");
});
test("Claude control response retains windows but omits account details", () => {
  const result = parseReply(
    {
      email: "private",
      rate_limits: {
        five_hour: { utilization: 35, resets_at: "2099-01-01T00:00:00Z" },
        limits: [
          {
            group: "weekly",
            scope: { model: { display_name: "Opus" } },
            percent: 12,
            resets_at: 4102444800,
          },
        ],
      },
    },
    "Pro",
  );
  assert.equal(result.source, "live");
  assert.equal(result.planLabel, "Pro");
  assert.deepEqual(
    result.meters.map((x) => x.utilization),
    [35, 12],
  );
  assert.ok(!JSON.stringify(result).includes("private"));
  assert.equal(parseReply({}), null);
});
test("sends all activity filters using repeated URL parameters", () => {
  const q = query({
    from: 1,
    to: 2,
    hourly: true,
    filters: {
      source: ["one", "two"],
      hostname: ["a+b", "a b"],
      model: ["ignored"],
    },
  });
  const params = new URL(q.activity, "https://example.org").searchParams;
  assert.deepEqual(params.getAll("source"), ["one", "two"]);
  assert.deepEqual(params.getAll("hostname"), ["a+b", "a b"]);
  assert.equal(params.has("model"), false);
});
test("multi-year queries require day granularity", () => {
  const span = { from: +new Date(2023, 0, 1), to: +new Date(2025, 11, 31) };
  assert.match(query(span).activity, /granularity=day/);
  assert.throws(() => query({ ...span, hourly: true }));
});
import { proxyReachable } from "../desktop/proxy.mjs";
import { EventEmitter } from "node:events";
test("proxy readiness probes the proxy only and skips direct connections", async () => {
  assert.equal(await proxyReachable({}), null);
  for (const event of ["error", "connect"]) {
    const ok = await proxyReachable(
      { HTTPS_PROXY: "http://localhost:7890" },
      (opts) => {
        assert.deepEqual(opts, { host: "localhost", port: 7890 });
        const s = Object.assign(new EventEmitter(), {
          destroy() {},
          setTimeout() {},
        });
        queueMicrotask(() => s.emit(event));
        return s;
      },
    );
    assert.equal(ok, event === "connect");
  }
});
test("Claude Ultra and extra credit amounts match the macOS display units", () => {
  const result = parseReply(
    {
      subscription_type: "max",
      rate_limits: {
        extra_usage: {
          is_enabled: true,
          used_credits: 125,
          monthly_limit: 500,
        },
      },
    },
    "Claude Ultra",
  );
  assert.equal(result.planLabel, "Ultra");
  assert.deepEqual(result.extraUsage, {
    enabled: true,
    spend: 1.25,
    limit: 5,
    utilization: 25,
  });
});
test("Claude cache rejects future, stale and reset windows and scopes models to a verified organization", () => {
  const now = Date.now();
  const utilization = {
    five_hour: {
      utilization: 42,
      resets_at: new Date(now + 5000).toISOString(),
    },
    seven_day: { utilization: 7, resets_at: new Date(now - 1).toISOString() },
  };
  const profile = {
    oauthAccount: {
      accountUuid: "u",
      emailAddress: "private@example.com",
      organizationName: "org",
    },
    cachedUsageUtilization: { accountUuid: "u", fetchedAtMs: now, utilization },
  };
  const read = () => claude(profile, undefined, now);
  const live = (organization) =>
    parseReply({ rate_limits: utilization }, "Max", {
      email: "private@example.com",
      organization,
    });
  assert.equal(read().meters.length, 1);
  assert.ok(read()._models.identity);
  assert.equal(read()._models.identity, live("org")._models.identity);
  assert.notEqual(read()._models.identity, live("other")._models.identity);
  assert.ok(!JSON.stringify(read()).includes("private"));
  delete profile.cachedUsageUtilization.accountUuid;
  assert.equal(read()._models.identity, null);
  for (const offset of [1, -604800001]) {
    profile.cachedUsageUtilization.fetchedAtMs = now + offset;
    assert.equal(read(), null);
  }
});
