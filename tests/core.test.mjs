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
      fetchedAtMs: 1,
      accountUuid: "a",
      utilization: { five_hour: { utilization: 24, resets_at: "2027-01-01" } },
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
