import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { homedir } from "node:os";
import {
  routeFor,
  fetchTraceRegion,
  proxyRequired,
  UNSUPPORTED_EGRESS_REGIONS,
} from "./cli/src/egress-check.js";

// Ask the installed Codex app server, never read or copy its authentication file.
export async function liveCodex() {
  const route = routeFor("https://chatgpt.com/");
  if (route !== "proxy") {
    if (route !== "direct" || proxyRequired()) return null;
    const region = await fetchTraceRegion("chatgpt.com");
    if (!region || UNSUPPORTED_EGRESS_REGIONS.includes(region)) return null;
  }
  return new Promise((resolve) => {
    const proc = spawn("codex", ["app-server", "--listen", "stdio://"], {
      cwd: homedir(),
      stdio: ["pipe", "pipe", "ignore"],
      env: {
        ...process.env,
        PATH: process.env.PATH + ":" + homedir() + "/.local/bin",
      },
    });
    const timer = setTimeout(() => finish(null), 15000);
    function finish(result) {
      clearTimeout(timer);
      proc.kill();
      resolve(result);
    }
    proc.on("error", () => finish(null));
    proc.stdin.on("error", () => finish(null));
    proc.on("exit", () => {
      clearTimeout(timer);
      resolve(null);
    });
    const send = (method, id, params) =>
      proc.stdin.write(JSON.stringify({ method, id, params }) + "\n");
    const lines = createInterface({ input: proc.stdout });
    lines.on("line", (line) => {
      try {
        const msg = JSON.parse(line);
        if (msg.error) return finish(null);
        if (msg.id === 1) {
          send("initialized");
          send("account/rateLimits/read", 2, {
            excludeResetCreditDetails: true,
          });
        }
        if (msg.id !== 2) return;
        const r =
          msg.result?.rateLimitsByLimitId?.codex ?? msg.result?.rateLimits;
        const count = msg.result?.rateLimitResetCredits?.availableCount;
        const meters = [r.primary, r.secondary]
          .filter((w) => Number.isFinite(w?.usedPercent))
          .map((w) => ({
            label:
              w.windowDurationMins === 10080
                ? "7d"
                : w.windowDurationMins
                  ? w.windowDurationMins / 60 + "h"
                  : "当前",
            utilization: w.usedPercent,
            resetsAt: w.resetsAt
              ? new Date(w.resetsAt * 1000).toISOString()
              : undefined,
          }));
        finish(
          meters.length
            ? {
                id: "codex",
                source: "live",
                planLabel: r.planType,
                resetCreditsCount:
                  Number.isSafeInteger(count) && count > 0 ? count : undefined,
                status: "ok",
                fetchedAt: new Date().toISOString(),
                meters,
              }
            : null,
        );
      } catch {
        finish(null);
      }
    });
    send("initialize", 1, {
      clientInfo: { name: "vibe_usage_linux", version: "0.5.1" },
    });
  });
}
