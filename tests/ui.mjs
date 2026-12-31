import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import path from "node:path";
import { zipSync, strToU8 } from "fflate";
import { execFileSync } from "node:child_process";
const b = await chromium.launch({
  executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
  chromiumSandbox: true,
});
try {
  for (const colorScheme of ["light", "dark"])
    for (const classic of [false, true])
      for (const label of ["main", "settings"]) {
        const p = await b.newPage({
          viewport:
            label === "main"
              ? { width: 520, height: 606 }
              : { width: 700, height: 460 },
          colorScheme,
        });
        p.setDefaultTimeout(3000);
        const errors = [];
        p.on("pageerror", (e) => errors.push(e.message));
        await p.route("**/*", (r) => {
          const u = new URL(r.request().url());
          return u.origin === "http://localhost"
            ? r.fulfill({ path: path.resolve("dist", "." + u.pathname) })
            : r.abort();
        });
        await p.exposeFunction("compileFixture", (payload) => {
          const raw = execFileSync(
            "src-tauri/runtime/node",
            ["src-tauri/runtime/skin-modules.mjs"],
            { input: JSON.stringify(payload), encoding: "utf8", timeout: 8000 },
          );
          return JSON.parse(raw.split("\nVUL:").at(-1)).result;
        });
        await p.addInitScript(
          ({ label, classic }) => {
            if (window.top !== window) return;
            if (location.search === "?testSkin") label = "main";
            if (location.search === "?preview") {
              label = "preview";
              Object.defineProperty(navigator, "clipboard", {
                value: {
                  writeText: async (text) => {
                    window.copied = text;
                  },
                },
              });
            }
            localStorage.setItem("classic", JSON.stringify(classic));
            localStorage.setItem("live", "true");
            const now = Date.now();
            const quota = (id, a, b) => ({
              status: "ok",
              id,
              source: "live",
              planLabel: id === "claude" ? "Max" : undefined,
              fetchedAt: new Date().toISOString(),
              meters: (classic && id === "claude"
                ? [a, b, 80, 75]
                : b
                  ? [a, b]
                  : [a]
              ).map((x, i) => ({
                label: ["5h", "7d", "Opus", "Sonnet"][i],
                utilization: 100 - x,
                resetsAt: new Date(now + 3600000 * (i ? 40 : 3)).toISOString(),
              })),
            });
            const signedOut = location.search === "?signedOut";
            if (signedOut) {
              localStorage.setItem(
                "choices",
                JSON.stringify({ cursor: false, grok: true }),
              );
              window.actions = [];
            }
            const folded = location.search === "?folded";
            const slow = location.search === "?slow";
            if (slow)
              localStorage.setItem(
                "choices",
                JSON.stringify({ antigravity: true }),
              );
            window.hiddenPanel = slow;
            window.events = {};
            window.reads = [];
            const products = (
              slow
                ? ["cursor", "antigravity"]
                : folded
                  ? ["cursor", "grok", "kimi-code", "zcode"]
                  : ["cursor", "grok"]
            ).map((id) => ({
              id,
              detected: true,
            }));
            window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
              unregisterListener: () => {},
            };
            window.__TAURI_INTERNALS__ = {
              metadata: { currentWebview: { label }, currentWindow: { label } },
              transformCallback: (handler) => handler,
              invoke: async (cmd, { action, payload } = {}) =>
                action === "codex"
                  ? {
                      ...quota("codex", 88, 21),
                      planLabel: "plus",
                      resetCreditsCount: 2,
                    }
                  : action === "skinModules"
                    ? window.compileFixture(payload)
                    : action === "fit"
                      ? (window.lastFit = payload)
                      : cmd === "local_status"
                        ? {
                            at: new Date().toISOString(),
                            windows: [
                              {
                                minutes: 300,
                                remaining: 88,
                                reset: now / 1000 + 7000,
                              },
                              {
                                minutes: 10080,
                                remaining: 21,
                                reset: now / 1000 + 400000,
                              },
                            ],
                          }
                        : action === "status"
                          ? {
                              scope: window.scope ?? "a",
                              linked: !signedOut,
                              history: [
                                {
                                  result: "success",
                                  endedAt: new Date(
                                    now - 1560000,
                                  ).toISOString(),
                                },
                              ],
                              products,
                              claude: quota("claude", 64, 69),
                            }
                          : action === "quota"
                            ? [
                                quota("cursor", 59),
                                folded && !window.retried
                                  ? {
                                      ...quota("grok", 12),
                                      meters: [],
                                      status: "error",
                                    }
                                  : quota("grok", 12),
                                ...(folded
                                  ? [
                                      quota("kimi-code", 56, 77),
                                      {
                                        ...quota("zcode", 27),
                                        planLabel: "Long plan ".repeat(32),
                                      },
                                    ]
                                  : []),
                              ]
                            : action === "sources"
                              ? { supported: [], roots: {}, sources: [] }
                              : action === "usage"
                                ? {
                                    scope: window.scope ?? "a",
                                    buckets: [
                                      1, 3, 1, 2, 4, 5, 1, 0, 0, 0, 0, 0, 0, 0,
                                      1, 6, 7, 1, 0, 1, 10, 9,
                                    ].map((v, i) => ({
                                      bucketStart: new Date(
                                        now - 3600000 * (21 - i),
                                      ).toISOString(),
                                      estimatedCost: v * 0.89,
                                      source: "codex",
                                      model: "GPT",
                                      hostname: "laptop",
                                      project: "demo",
                                      inputTokens: v * 1398000,
                                      cachedInputTokens: v * 1300000,
                                    })),
                                    activity: {
                                      activeSeconds: 13320,
                                      workSeconds: 14000,
                                      series: [],
                                    },
                                  }
                                : false,
            };
            const api = window.__TAURI_INTERNALS__;
            const invoke = api.invoke;
            api.invoke = (cmd, args) => {
              if (cmd === "plugin:event|listen") {
                window.events[args.event] = args.handler;
                return Promise.resolve(1);
              }
              if (args?.action === "panelVisible")
                return Promise.resolve(!window.hiddenPanel);
              if (
                cmd === "local_status" ||
                ["quota", "codex", "claude"].includes(args?.action)
              )
                window.reads.push(args?.payload?.[0] || args?.action || cmd);
              if (slow && args?.action === "quota") {
                const [id] = args.payload;
                if (id === "antigravity")
                  return new Promise((resolve) => {
                    window.finishSlow = (left = 8) =>
                      resolve([quota(id, left)]);
                  });
                return Promise.resolve([
                  {
                    ...quota(
                      id,
                      window.reads.filter((x) => x === id).length === 1
                        ? 90
                        : 10,
                    ),
                    source: "cache",
                    failureReason: "timedOut",
                    dataAsOf: new Date(now - 31 * 60000).toISOString(),
                  },
                ]);
              }
              if (signedOut && args?.action) {
                window.actions.push(args);
                if (args.action === "quota") {
                  return Promise.resolve([
                    window.recovered
                      ? quota("grok", 12)
                      : {
                          ...quota("grok", 12),
                          pauseReason: "proxyNotDetected",
                        },
                  ]);
                }
              }
              if (
                args?.action === "quota" &&
                folded &&
                args.payload.length === 1 &&
                args.payload[0] === "grok"
              )
                window.retried =
                  (window.grokReads = (window.grokReads ?? 0) + 1) > 1;
              if (args?.action === "previewData")
                return Promise.resolve({
                  html: '<a href="https://example.invalid/secret">blocked</a>\n<script>throw new Error("private detail")</script>\n<script>vibeUsage.action("quit",{private:"argument"})</script>',
                  quotas: [],
                });
              if (args?.action === "chooseSkin")
                return Promise.resolve("<p>draft-watch</p>");
              if (args?.action === "followSkin")
                localStorage.setItem("testGeneration", args.payload || "");
              if (
                args?.action === "activeSkin" &&
                args.payload === localStorage.getItem("testGeneration")
              )
                return Promise.resolve("<p>live-watch</p>");
              return invoke(cmd, args);
            };
          },
          { label, classic },
        );
        await p.goto("http://localhost/index.html");
        await p.waitForSelector(label === "main" ? ".metrics" : ".pages");
        await p.evaluate(() => document.fonts.ready);
        if (process.env.SHOTS)
          await p.screenshot({
            animations: "disabled",
            path: path.join(
              process.env.SHOTS,
              [label, colorScheme, classic ? "classic" : "modern"].join("-") +
                ".png",
            ),
          });
        assert.ok(
          await p.evaluate(() => document.body.scrollWidth <= innerWidth),
        );
        if (!classic && label === "main")
          assert.ok(
            await p.evaluate(
              () => document.body.scrollHeight <= innerHeight + 1,
            ),
          );
        if (label === "main") {
          assert.equal(await p.locator(".brand svg").count(), 4);
          await p.locator("#card-codex .brand").hover();
          await p.waitForSelector("#card-codex .tooltip");
          await p
            .locator("#card-codex")
            .getByText(classic ? "重置券 ×2" : "重置券 2 张", { exact: true })
            .waitFor({ state: "visible" });
          await p.locator("header b").hover();
          if (classic) {
            const claude = p.locator("#card-claude");
            assert.equal(
              await claude.locator(".plan-label").textContent(),
              "Max",
            );
            assert.equal(await claude.locator(".meter").count(), 3);
            await claude.locator(".fold-meters").click();
            assert.equal(await claude.locator(".meter").count(), 4);
            await claude.locator(".fold-meters").click();
            const tabs = p.locator(".tabs button");
            assert.equal(
              await tabs.first().getAttribute("aria-pressed"),
              "true",
            );
            await tabs.nth(3).click();
            await p.waitForFunction(
              () => document.querySelector(".providers").scrollLeft > 100,
            );
            assert.equal(
              await tabs.nth(3).getAttribute("aria-pressed"),
              "true",
            );
            await p.reload();
            await p.waitForFunction(
              () => document.querySelector(".providers")?.scrollLeft > 100,
            );
            assert.equal(
              await tabs.nth(3).getAttribute("aria-pressed"),
              "true",
            );
            await p.locator(".providers").hover();
            await p.mouse.wheel(-1000, 0);
            await p.waitForFunction(
              () =>
                document
                  .querySelector(".tabs button")
                  ?.getAttribute("aria-pressed") === "true",
            );
            await tabs.first().click();
          }
          await p.getByLabel("筛选与日期").click();
          await p.getByLabel("开始日期").fill("2023-01-01");
          assert.equal(await p.locator(".chip").count(), 0);
          await p.getByText("应用", { exact: true }).click();
          await p.waitForSelector(".chip");
          await p.locator("#card-codex .brand").click();
          await p.waitForSelector("#card-codex.chosen");
          if (!classic) {
            await p.locator(".chip.subscription").click();
            assert.equal(await p.locator(".chip").count(), 1);
            assert.equal(await p.locator("#card-codex.chosen").count(), 0);
            const values = p.locator(".metrics button");
            const checkFigures = async () => {
              await p.waitForFunction(
                () =>
                  document.querySelectorAll(".modern-figures [data-old]")
                    .length === 0,
              );
              const dimensions = await p
                .locator(".modern-figures strong")
                .evaluateAll((nodes) =>
                  nodes.map((el) => {
                    const box = el.parentElement.getBoundingClientRect(),
                      n = el.getBoundingClientRect();
                    return {
                      fits:
                        n.left >= box.left - 1 &&
                        n.top >= box.top - 1 &&
                        n.right <= box.right + 1 &&
                        n.bottom <= box.bottom + 1,
                      size: getComputedStyle(el).fontSize,
                    };
                  }),
                );
              assert.equal(dimensions.length, 4);
              assert.ok(
                dimensions.every(
                  (d) => d.fits && d.size === dimensions[0].size,
                ),
                JSON.stringify(dimensions),
              );
              return parseInt(dimensions[0].size);
            };
            assert.equal(await checkFigures(), 30);
            assert.equal(
              await values.nth(0).locator("strong").textContent(),
              "$46.3",
            );
            await values.nth(3).hover();
            assert.equal(
              await values.nth(3).locator(".figure-hint").innerText(),
              "3h 42m",
            );
            await values.nth(0).hover();
            assert.match(
              await values.nth(0).locator(".figure-hint").innerText(),
              /46\.2800/,
            );
            const edge = async (right, table) => {
              const chart = p.locator(".modern-chart");
              const rect = await chart.boundingBox();
              await p.mouse.move(
                rect.x + (right ? rect.width - 1 : 1),
                rect.y + 70,
              );
              await p.waitForFunction(
                ([right, table]) => {
                  const tip = document.querySelector(".chart-readout");
                  const marker = document.querySelector(".hover-dot");
                  if (
                    !tip ||
                    !marker ||
                    tip.classList.contains("table") !== table
                  )
                    return false;
                  const r = tip.getBoundingClientRect(),
                    m = marker.getBoundingClientRect(),
                    peak = document
                      .querySelector(".chart-peak")
                      .getBoundingClientRect();
                  return (
                    (right ? m.x > innerWidth / 2 : m.x < innerWidth / 2) &&
                    r.left >= 0 &&
                    r.right <= innerWidth &&
                    (r.right <= peak.left ||
                      r.left >= peak.right ||
                      r.top >= peak.bottom ||
                      r.bottom <= peak.top) &&
                    (!table || (right ? r.right < m.left : r.left > m.right))
                  );
                },
                [right, table],
              );
              assert.equal(await chart.locator(".end-dot").count(), 1);
            };
            await edge(false, false);
            await edge(true, false);
            await values.nth(0).click();
            assert.match(await values.nth(0).innerText(), /¥/);
            await values.nth(1).click();
            await values.nth(1).click();
            assert.match(await values.nth(1).innerText(), /万|亿/);
            await edge(false, true);
            await edge(true, true);
            await p.locator(".chart svg").hover();
            await p.waitForSelector(".chart-readout.table");
            assert.match(
              await p.locator(".chart-readout").innerText(),
              /总 Token/,
            );
            await p.evaluate(() => {
              window.dispatchEvent(new WheelEvent("wheel", { deltaY: 1 }));
              document
                .querySelector(".chart")
                .dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
            });
            await p.waitForSelector(".chart-readout", {
              state: "hidden",
              timeout: 1500,
            });
            await p.waitForFunction(() => {
              document
                .querySelector(".chart")
                .dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
              return !!document.querySelector(".chart-readout");
            });
            await p.evaluate(() => {
              const api = window.__TAURI_INTERNALS__;
              const invoke = api.invoke.bind(api);
              api.invoke = (cmd, args) => {
                if (args?.action !== "usage") return invoke(cmd, args);
                api.invoke = invoke;
                return new Promise((resolve) => {
                  window.finishUsage = async () => {
                    const data = await invoke(cmd, args);
                    data.buckets[0].estimatedCost = 12345;
                    resolve(data);
                  };
                });
              };
            });
            await p.getByRole("button", { name: "7D", exact: true }).click();
            await p.waitForSelector(".usage-figures[inert] .metrics");
            const reduced = colorScheme === "dark";
            await p.emulateMedia({
              reducedMotion: reduced ? "reduce" : "no-preference",
            });
            await p.evaluate(() => {
              window.rolled = false;
              const listener = new MutationObserver(() => {
                if (document.querySelector(".modern-figures b[data-old]"))
                  window.rolled = true;
              });
              listener.observe(document.querySelector(".modern-figures"), {
                attributes: true,
                subtree: true,
                attributeFilter: ["data-old"],
              });
              window.rollListener = listener;
              return window.finishUsage();
            });
            await p.waitForSelector(".usage-figures:not([inert]) .metrics");
            assert.ok((await checkFigures()) < 30);
            assert.equal(
              await p.evaluate(() => {
                window.rollListener.disconnect();
                return window.rolled;
              }),
              !reduced,
            );
            await p.emulateMedia({ reducedMotion: "no-preference" });
            assert.equal(
              await p.locator(".chart-axis small").last().innerText(),
              "今天",
            );
            await p.getByRole("button", { name: "24H", exact: true }).click();
            await p.waitForSelector(".usage-figures:not([inert]) .metrics");
          }
          await p.locator("details summary").click();
          assert.equal(await p.locator(".donut:visible").count(), 5);
          if (classic) {
            await p.goto("http://localhost/index.html?signedOut");
            const grok = p.locator('.tabs button[aria-label="Grok"]');
            await grok.locator(".warning-dot").waitFor();
            assert.match(await grok.getAttribute("title"), /读取已暂停/);
            assert.equal(await p.locator("#card-grok .meter").count(), 1);
            assert.equal(await p.locator("footer button").count(), 2);
            await p.evaluate(() => {
              window.recovered = true;
              window.actions = [];
            });
            await p.locator('footer [title="刷新订阅配额"]').click();
            await p.locator('.tabs button[title="Grok · 查看额度"]').waitFor();
            assert.equal(await grok.locator(".warning-dot").count(), 0);
            await p.locator('footer [title="退出桌面端"]').click();
            const actions = await p.evaluate(() => window.actions);
            assert.deepEqual(
              actions.filter((a) => a.action === "quota").map((a) => a.payload),
              [["grok"]],
            );
            assert.ok(actions.some((a) => a.action === "quit"));
            assert.ok(
              !actions.some((a) => ["sync", "usage"].includes(a.action)),
            );
            await p.evaluate(() =>
              localStorage.setItem(
                "choices",
                JSON.stringify({ claude: false, cursor: false, grok: false }),
              ),
            );
            await p.goto("http://localhost/index.html");
            await p.waitForSelector("#card-codex");
            assert.ok(
              await p.evaluate(
                () =>
                  document.querySelector("#card-codex").offsetWidth ===
                  document.querySelector(".providers").clientWidth,
              ),
            );
          }
          if (!classic) {
            await p.goto("http://localhost/index.html?slow");
            await p.locator(".metrics").waitFor();
            assert.deepEqual(await p.evaluate(() => window.reads), []);
            await p.evaluate(() => {
              window.hiddenPanel = false;
              window.events["panel-open"]();
            });
            await p.locator("#card-cursor .badge.muted").waitFor();
            await p.locator("#card-cursor .brand").hover();
            await p
              .locator("#card-cursor .quota-note")
              .getByText(/31 分钟前读取 · 读取超时/)
              .waitFor();
            assert.equal(
              await p.locator("#card-antigravity .meter").count(),
              0,
            );
            await p.evaluate(() => {
              window.hiddenPanel = true;
              window.finishSlow();
            });
            await p.locator("#card-antigravity .meter").waitFor();
            await p.evaluate(() => {
              window.hiddenPanel = false;
              window.events["panel-open"]();
            });
            await p.waitForFunction(
              () =>
                window.reads.filter((x) => x === "local_status").length === 2,
            );
            assert.equal(
              await p.evaluate(
                () => window.reads.filter((x) => x === "antigravity").length,
              ),
              1,
            );
            await p.locator('[title="刷新额度与用量"]').click();
            await p.waitForFunction(
              () =>
                window.reads.filter((x) => x === "antigravity").length === 2,
            );
            await p.locator("#card-cursor .badge.red").waitFor();
            await p.evaluate(() => {
              localStorage.setItem(
                "choices",
                JSON.stringify({ antigravity: true, cursor: false }),
              );
              window.dispatchEvent(
                new StorageEvent("storage", { key: "choices" }),
              );
            });
            await p.locator("#card-cursor").waitFor({ state: "detached" });
            await p.evaluate(() => window.finishSlow(47));
            await p
              .locator("#card-antigravity .meter")
              .getByText("47%")
              .waitFor();
            await p.evaluate(() => {
              window.scope = "b";
              window.events["panel-open"]();
            });
            await p.waitForFunction(
              () =>
                window.reads.filter((x) => x === "antigravity").length === 3,
            );
            await p
              .locator("#card-antigravity .meter")
              .waitFor({ state: "detached" });
            await p.evaluate(() => {
              window.finishSlow(73);
              localStorage.removeItem("choices");
            });
            await p
              .locator("#card-antigravity .meter")
              .getByText("73%")
              .waitFor();
            await p.goto("http://localhost/index.html?folded");
            const fold = p.locator(".quota-fold button");
            await fold.hover();
            await p.waitForSelector(".fold-grid");
            assert.equal(await p.locator(".fold-item").count(), 3);
            assert.equal(await fold.locator("svg").count(), 3);
            await p.getByText("77%", { exact: true }).first().waitFor();
            await fold.click();
            await p.waitForSelector("#more-quotas #card-zcode");
            assert.ok(
              (await fold.boundingBox()).y <
                (await p.locator("#more-quotas").boundingBox()).y,
            );
            await p.locator("#card-grok .quota-repair").click();
            await p.locator("#card-grok .meter").waitFor();
            await p.setViewportSize({ width: 420, height: 360 });
            await p.locator("#card-zcode .brand").hover();
            await p.waitForSelector("#card-zcode .tooltip");
            await p.waitForFunction(() => {
              const r = document
                .querySelector("#card-zcode .tooltip")
                .getBoundingClientRect();
              return (
                r.left >= 0 &&
                r.right <= innerWidth &&
                r.top >= 0 &&
                r.bottom <= innerHeight - 36
              );
            });
            await p.setViewportSize({ width: 520, height: 606 });
            await fold.click();
            await p.waitForSelector("#more-quotas", { state: "detached" });
            await p.evaluate(() =>
              localStorage.setItem("showQuotaSection", "false"),
            );
            await p.goto("http://localhost/index.html");
            await p.locator(".metrics").waitFor();
            assert.equal(await p.locator(".providers").count(), 0);
            await p.locator('footer [title*="立即上传"]').click();
            await p.locator('footer [title*="立即上传"]:enabled').waitFor();
            assert.deepEqual(await p.evaluate(() => window.reads), []);
            await p.evaluate(async () => {
              localStorage.setItem(
                "skin",
                JSON.stringify(await (await fetch("/minimal.html.txt")).text()),
              );
            });
            await p.reload();
            await p
              .frameLocator("iframe")
              .locator("#cost-whole")
              .waitFor({ state: "visible" });
            assert.equal(
              await p.locator("iframe").getAttribute("sandbox"),
              "allow-scripts",
            );
            await p.waitForFunction(
              () =>
                window.lastFit?.width === 360 && window.lastFit.height === 276,
            );
            assert.equal(await p.locator(".providers:visible").count(), 0);
            assert.ok(
              (await p.locator("iframe").getAttribute("srcdoc")).includes(
                "data:font/ttf;base64,",
              ),
            );
            for (const [file, selector, width, height] of [
              ["all-data", '[data-path="data.meta.timezone"]', 520, 620],
              ["template", "#cost", 360, 200],
            ]) {
              await p.evaluate(
                async (file) =>
                  localStorage.setItem(
                    "skin",
                    JSON.stringify(
                      await (await fetch("/" + file + ".html.txt")).text(),
                    ),
                  ),
                file,
              );
              await p.reload();
              await p
                .frameLocator("iframe")
                .locator(selector)
                .waitFor({ state: "visible" });
              await p.waitForFunction(
                ([w, h]) =>
                  window.lastFit?.width === w &&
                  window.lastFit.height ===
                    Math.min(h, screen.availHeight - 96) + 32,
                [width, height],
              );
              if (file === "all-data") {
                const frame = await (
                  await p.locator("iframe").elementHandle()
                ).contentFrame();
                await frame.waitForFunction(
                  () =>
                    window.vibeUsage.data?.usage.figures === "fresh" &&
                    window.vibeUsage.data.quota.some(
                      (q) =>
                        q.provider === "codex" && q.read.state === "normal",
                    ),
                  null,
                  { timeout: 3000 },
                );
                await p.evaluate(() => {
                  const api = window.__TAURI_INTERNALS__;
                  const invoke = api.invoke.bind(api);
                  api.invoke = (cmd, args) =>
                    args?.action === "usage"
                      ? new Promise((_, reject) => {
                          window.rejectUsage = reject;
                        })
                      : invoke(cmd, args);
                });
                await frame.locator('[data-action="setPeriod"] button').click();
                await frame.waitForFunction(
                  () => {
                    const u = window.vibeUsage.data.usage;
                    return (
                      u.loading &&
                      u.figures === "stale" &&
                      u.period.id === "7d" &&
                      u.figuresPeriod.id === "24h"
                    );
                  },
                  null,
                  { timeout: 3000 },
                );
                await p.evaluate(() => window.rejectUsage("synthetic failure"));
                await frame.waitForFunction(
                  () => {
                    const u = window.vibeUsage.data.usage;
                    return (
                      !u.loading &&
                      u.error === "readFailed" &&
                      u.figures === "none" &&
                      u.total === null
                    );
                  },
                  null,
                  { timeout: 3000 },
                );
              }
            }
            const amount = p.frameLocator("iframe").locator("#cost");
            await amount.click();
            assert.match(await amount.innerText(), /¥/);
            await p.waitForFunction(() =>
              Object.keys(localStorage).some((k) => k.startsWith("vul-skin-")),
            );
            await p.reload();
            await p
              .frameLocator("iframe")
              .getByText(/¥/)
              .waitFor({ state: "visible" });
            await p.getByText("显示原生面板", { exact: true }).click();
            await p.locator("iframe").waitFor({ state: "detached" });
            assert.equal(await p.locator(".providers").count(), 0);
            await p.evaluate(() => {
              localStorage.setItem("showQuotaSection", "true");
              window.dispatchEvent(
                new StorageEvent("storage", { key: "showQuotaSection" }),
              );
            });
            await p.waitForSelector(".providers");
            await p.waitForSelector(".metrics");
          }
        } else {
          for (const title of [
            "订阅配额",
            "数据同步",
            "外观",
            "用量来源",
            "数据目录",
            "关于",
            "通用",
          ]) {
            await p.getByRole("button", { name: title, exact: true }).click();
            assert.equal(await p.locator("section:visible h2").count(), 1);
            if (title === "订阅配额") {
              const toggle = p.getByLabel("显示订阅配额");
              await toggle.uncheck();
              await p.waitForFunction(
                () => localStorage.getItem("showQuotaSection") === "false",
              );
              await toggle.check();
            }
            if (title === "外观" && !classic) {
              const zip = zipSync({
                "index.html": strToU8(
                  '<script type="module" src="js/start.js"></script>',
                ),
                "js/start.js": strToU8(
                  "const name='helper';const {value}=await import(`../views/${name}.mjs`);await import('../views/'+name+'.mjs');const payload=await (await fetch('./data/settings.json')).json();const denied=await fetch('../outside.txt').then(()=>false,()=>true);document.title=value;document.body.textContent=payload.enabled&&denied&&globalThis.loaded===1&&!globalThis.unused?value:'failed'",
                ),
                "data/settings.json": strToU8('{"enabled":true}'),
                "views/helper.mjs": strToU8(
                  "globalThis.loaded=(globalThis.loaded||0)+1;export {value} from '../shared.js'",
                ),
                "views/unused.mjs": strToU8("globalThis.unused=true"),
                "shared.js": strToU8("export const value='bundled-demo'"),
              });
              await p.locator('input[accept*=".zip"]').setInputFiles({
                name: "demo.zip",
                mimeType: "application/zip",
                buffer: Buffer.from(zip),
              });
              await p.waitForFunction(() =>
                document
                  .querySelector("textarea")
                  ?.value.includes("bundled-demo"),
              );
              assert.notEqual(await p.title(), "bundled-demo");
              await p
                .getByRole("button", { name: "应用皮肤", exact: true })
                .click();
              await p.waitForFunction(
                () => !!localStorage.getItem("skinRevision"),
              );
              await p.goto("http://localhost/index.html?testSkin");
              await p
                .frameLocator("iframe")
                .getByText("bundled-demo", { exact: true })
                .waitFor({ state: "visible" });
              assert.notEqual(await p.title(), "bundled-demo");
              await p.goto("http://localhost/index.html");
              await p
                .getByRole("button", { name: "外观", exact: true })
                .click();
              const previous = await p.evaluate(() =>
                localStorage.getItem("skinRevision"),
              );
              await p
                .getByRole("button", { name: "极简", exact: true })
                .click();
              await p
                .getByRole("button", { name: "应用皮肤", exact: true })
                .click();
              await p.waitForFunction(
                (old) => localStorage.getItem("skinRevision") !== old,
                previous,
              );
              await p.reload();
              await p
                .getByRole("button", { name: "外观", exact: true })
                .click();
              await p.waitForFunction(() =>
                document
                  .querySelector("textarea")
                  ?.value.includes("renderCost"),
              );
              await p
                .getByText("跟随皮肤目录更新草稿…", { exact: true })
                .click();
              await p.getByText("应用并跟随文件更新", { exact: true }).click();
              await p
                .getByText("停止跟随并保留当前皮肤", { exact: true })
                .waitFor();
              await p.evaluate(() => sessionStorage.clear());
              await p.goto("http://localhost/index.html?testSkin");
              await p.frameLocator("iframe").getByText("live-watch").waitFor();
              if (colorScheme === "dark") {
                // Simulate another window replacing the active generation while
                // the main panel is still polling the previous watch.
                await p.evaluate(async () => {
                  const api = window.__TAURI_INTERNALS__,
                    original = api.invoke;
                  let reads = 0;
                  api.invoke = (cmd, args) => {
                    if (args?.action !== "activeSkin")
                      return original(cmd, args);
                    if (++reads === 2) window.staleReadFinished = true;
                    return Promise.resolve("<p>obsolete</p>");
                  };
                  await new Promise((resolve, reject) => {
                    const open = indexedDB.open("vul-active");
                    open.onsuccess = () => {
                      const tx = open.result.transaction("skin", "readwrite");
                      tx.objectStore("skin").put(
                        { html: "<p>live-watch</p>", followId: "replacement" },
                        "current",
                      );
                      tx.oncomplete = () => {
                        open.result.close();
                        resolve();
                      };
                      tx.onabort = () => reject(tx.error);
                    };
                  });
                });
                await p.waitForFunction(() => window.staleReadFinished, null, {
                  timeout: 5000,
                });
                assert.equal(
                  await p
                    .frameLocator("iframe")
                    .getByText("live-watch")
                    .count(),
                  1,
                );
              }
              await p.goto("http://localhost/index.html");
              await p
                .getByRole("button", { name: "外观", exact: true })
                .click();
              await p
                .getByText("停止跟随并保留当前皮肤", { exact: true })
                .click();
              await p
                .getByText("停止跟随并保留当前皮肤", { exact: true })
                .waitFor({ state: "detached" });
              await p.reload();
              await p
                .getByRole("button", { name: "外观", exact: true })
                .click();
              await p.waitForFunction(() =>
                document
                  .querySelector("textarea")
                  ?.value.includes("live-watch"),
              );
              await p
                .getByRole("button", { name: "恢复原生面板", exact: true })
                .click();
              await p.waitForFunction(
                () => document.querySelector("textarea")?.value === "",
              );
            }
          }
        }
        assert.deepEqual(errors, []);
        if (label === "settings" && !classic) {
          await p.goto("http://localhost/index.html?preview");
          const log = p.getByRole("log");
          await log.getByText(/脚本错误/).waitFor();
          await log.getByText("动作不可用", { exact: false }).waitFor();
          await p.frameLocator("iframe").getByText("blocked").press("Enter");
          await log.getByText(/导航被拦截/).waitFor();
          assert.equal(await log.locator(":scope > div").count(), 3);
          await p.waitForFunction(
            () =>
              window.lastFit?.height === Math.min(404, screen.availHeight - 96),
          );
          await p.getByText("复制报错").click();
          await p.waitForFunction(() => !!window.copied);
          const copied = await p.evaluate(() => window.copied);
          assert.match(copied, /脚本错误　预览 HTML · 第 2 行/);
          assert.doesNotMatch(copied, /private|secret|example|quit|argument/);
          assert.deepEqual(errors, ["private detail"]);
        }
        console.log(label, colorScheme, classic ? "classic" : "modern", "OK");
        await p.close();
      }
} finally {
  await b.close();
}
