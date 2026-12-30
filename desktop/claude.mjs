import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { homedir } from "node:os";
import { claude } from "./core.mjs";
import {
  routeFor,
  fetchTraceRegion,
  proxyRequired,
  UNSUPPORTED_EGRESS_REGIONS,
} from "./cli/src/egress-check.js";

export function parseReply(reply, plan, account = {}) {
  const quota = claude(
    {
      cachedUsageUtilization: {
        fetchedAtMs: Date.now(),
        utilization: reply?.rate_limits,
      },
    },
    account,
  );
  if (!quota) return null;
  const value = reply.subscription_type || plan;
  const label = typeof value === "string" ? value.trim().toLowerCase() : "";
  const display =
    label === "max" && plan?.toLowerCase?.().trim() === "claude ultra"
      ? "Ultra"
      : label === "claude ultra"
        ? "Ultra"
        : label.charAt(0).toUpperCase() + label.slice(1);
  return {
    ...quota,
    source: "live",
    planLabel: display || undefined,
  };
}
export async function liveClaude() {
  if (routeFor("https://api.anthropic.com/") !== "proxy") {
    if (proxyRequired()) return null;
    const region = await fetchTraceRegion("api.anthropic.com");
    if (!region || UNSUPPORTED_EGRESS_REGIONS.includes(region)) return null;
  }
  const quiet = {
    DISABLE_TELEMETRY: "1",
    DISABLE_ERROR_REPORTING: "1",
    DISABLE_AUTOUPDATER: "1",
    DISABLE_UPDATES: "1",
    CLAUDE_CODE_DISABLE_FEATURE_FLAGS: "1",
    DISABLE_GROWTHBOOK: "1",
    CLAUDE_CODE_DISABLE_FAST_MODE: "1",
    CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL: "1",
  };
  return new Promise((resolve) => {
    const args = [
      "--print",
      "--safe-mode",
      "--no-session-persistence",
      "--strict-mcp-config",
      "--mcp-config",
      '{"mcpServers":{}}',
      "--tools",
      "",
      "--output-format",
      "stream-json",
      "--input-format",
      "stream-json",
      "--verbose",
      "--settings",
      JSON.stringify({ env: quiet }),
    ];
    const child = spawn("claude", args, {
      cwd: homedir(),
      stdio: ["pipe", "pipe", "ignore"],
      env: {
        ...process.env,
        ...quiet,
        PATH: process.env.PATH + ":" + homedir() + "/.local/bin",
      },
    });
    let done = false,
      account,
      initialized = false;
    const timer = setTimeout(() => finish(null), 20000);
    function finish(value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.stdin.end();
      if (child.exitCode === null)
        setTimeout(() => child.kill("SIGKILL"), 500).unref();
      resolve(value);
    }
    child.on("error", () => finish(null));
    child.on("exit", () => finish(null));
    child.stdin.on("error", () => finish(null));
    const send = (request_id, request) =>
      child.stdin.write(
        JSON.stringify({ type: "control_request", request_id, request }) + "\n",
      );
    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const msg = JSON.parse(line);
        if (done || msg.type !== "control_response") return;
        const r = msg.response;
        if (r.subtype !== "success") return finish(null);
        if (!initialized && r.request_id === "init") {
          initialized = true;
          account = r.response?.account;
          send("usage", { subtype: "get_usage", skip_behaviors: true });
        } else if (initialized && r.request_id === "usage")
          finish(parseReply(r.response, account?.subscriptionType, account));
      } catch {
        finish(null);
      }
    });
    send("init", { subtype: "initialize" });
  });
}
