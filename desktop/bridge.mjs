import { createHash } from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  rmSync,
  existsSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { homedir, hostname } from "node:os";
import { EXTRA_ROOT_SOURCES } from "./cli/src/extra-roots.js";
import { execFile, execFileSync } from "node:child_process";
import {
  patchConfig,
  loadConfig,
  saveConfig,
  getConfigPath,
} from "./cli/src/config.js";
import { currentApiUrl, isPlaintextRemoteApiUrl } from "./cli/src/api-url.js";
import { getJson, requestDeviceCode, pollDeviceCode } from "./cli/src/api.js";
import { trustedLoginUrl } from "./cli/src/login-page.js";
import { isDaemonInstalled } from "./cli/src/daemon-service.js";
import { checkForUpdate } from "./cli/src/daemon-update.js";
import {
  autoUpdateOn,
  readCheck,
  CHECK_RESULTS,
  packageAt,
  preparedVersions,
  compareVersions,
} from "./cli/src/daemon-cli.js";
import { query, claude, shouldSync } from "./core.mjs";

import { desktopProxy, proxyReachable } from "./proxy.mjs";
import { setupEnvProxy } from "./cli/src/env-proxy.js";
import { setupSystemProxy } from "./cli/src/system-route.js";

const home = homedir(),
  base = join(
    process.env.XDG_DATA_HOME || join(home, ".local/share"),
    "vibe-usage-linux",
  );
const dir = join(base, "versions"),
  settings = join(base, "settings.json"),
  pending = join(base, "pending.json");
const read = (file, fallback = null) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
};
function write(file, data) {
  mkdirSync(base, { recursive: true, mode: 0o700 });
  const tmp = file + "." + process.pid;
  writeFileSync(tmp, JSON.stringify(data), { mode: 0o600, flag: "wx" });
  renameSync(tmp, file);
}
const config = loadConfig(),
  server = currentApiUrl(config?.apiUrl),
  linked = !!config?.apiKey;
const prefs = read(settings, {});
const own = packageAt(join(import.meta.dirname, "cli"));
const run = (cmd, args, timeout = 15000) =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout,
    maxBuffer: 8 * 1024 * 1024,
    killSignal: "SIGKILL",
  });
const launch = (v, args, timeout) =>
  run(process.execPath, [v.bin, ...args], timeout);
function select() {
  for (const v of preparedVersions(dir)) {
    if (compareVersions(v.version, own.version) <= 0) continue;
    try {
      const probe = JSON.parse(launch(v, ["quota", "discover", "--json"]));
      if (probe.schemaVersion === 1 && Array.isArray(probe.products)) return v;
    } catch {}
  }
  return own;
}
const cli = select();
function external() {
  try {
    const state = run(
      "/usr/bin/systemctl",
      [
        "--user",
        "show",
        "vibe-usage.service",
        "--property=ActiveState,UnitFileState",
        "--value",
      ],
      3000,
    )
      .trim()
      .split("\n");
    return (
      state.some((s) =>
        [
          "active",
          "activating",
          "reloading",
          "enabled",
          "enabled-runtime",
        ].includes(s),
      ) ||
      (isDaemonInstalled() && !state.includes("disabled"))
    );
  } catch {
    return isDaemonInstalled();
  }
}
function history() {
  return (
    read(join(dirname(getConfigPath()), "sync-history.json"))?.entries ?? []
  )
    .slice(-10)
    .map(({ endedAt, result, cliVersion, durationMs }) => ({
      endedAt,
      result,
      cliVersion,
      durationMs,
    }));
}
const accountScope = (config) =>
  createHash("sha256")
    .update(JSON.stringify([currentApiUrl(config?.apiUrl), config?.apiKey]))
    .digest("hex");
const scope = accountScope(config);
const credentialFile = join(base, "zcode.json");
const region = read(credentialFile)?.region;
function secret(operation, input) {
  return execFileSync(
    "/usr/bin/secret-tool",
    [
      operation,
      ...(operation === "store" ? ["--label=Vibe Usage Linux · ZCode"] : []),
      "application",
      "vibe-usage-linux",
      "product",
      "zcode",
    ],
    {
      input: input ?? "",
      encoding: "utf8",
      timeout: 30000,
      stdio: ["pipe", "pipe", "ignore"],
    },
  ).trim();
}
function status(skipQuotas) {
  const check = readCheck(dir);
  const profile = join(process.env.CLAUDE_CONFIG_DIR || home, ".claude.json");
  return {
    scope,
    region,
    project: config?.lastUploadProject,
    linked,
    external: external(),
    enabled: prefs.enabled !== false,
    managed: !!prefs.managed,
    server: new URL(server).origin,
    version: cli.version,
    node: process.versions.node,
    history: history(),
    check: check.attemptAt,
    update: autoUpdateOn()
      ? (CHECK_RESULTS[check.result]?.(check.version) ?? "尚无检查结果")
      : "CLI 已关闭自动更新",
    claude: skipQuotas ? undefined : claude(read(profile)),
    hasClaude: existsSync(profile),
    products: JSON.parse(launch(cli, ["quota", "discover", "--json"])).products,
  };
}
function open(url) {
  const target = new URL(url);
  if (
    !["https:", "http:"].includes(target.protocol) ||
    target.username ||
    target.password ||
    isPlaintextRemoteApiUrl(target.href)
  )
    throw Error("服务器链接无效");
  run("/usr/bin/xdg-open", [target.href]);
}
async function login(relink) {
  if (!relink && (linked || (!config && existsSync(getConfigPath()))))
    throw Error("已有 CLI 配置，请先检查账号状态");
  const device = await requestDeviceCode(server, {
    clientName: "Vibe Usage Linux",
    hostname: hostname(),
  });
  const url = trustedLoginUrl(device.verificationUriComplete, server);
  if (!url) throw Error("登录地址与服务器不匹配");
  const interval = Math.max(5, Number(device.interval) || 5);
  write(pending, {
    code: device.deviceCode,
    server,
    scope,
    relink,
    until: Date.now() + (device.expiresIn || 900) * 1000,
  });
  open(url);
  return { code: device.userCode, interval };
}
async function poll() {
  const ticket = read(pending);
  if (
    !ticket?.code ||
    !Number.isFinite(ticket.until) ||
    ticket.until <= Date.now()
  )
    throw Error("验证码已过期");
  if (ticket.server !== server || ticket.scope !== scope)
    throw Error("账号配置已变更，请重新登录");
  const response = await pollDeviceCode(server, ticket.code);
  const latest = loadConfig();
  if (
    ticket.until <= Date.now() ||
    accountScope(latest) !== scope ||
    (!latest && existsSync(getConfigPath())) ||
    read(pending)?.code !== ticket.code
  )
    throw Error("登录已取消或账号配置已变更");
  if (response.error === "authorization_pending") return false;
  if (
    !response.apiKey ||
    (!ticket.relink && (linked || (!config && existsSync(getConfigPath()))))
  )
    throw Error("登录已取消或账号配置已变更");
  saveConfig({
    ...latest,
    apiKey: response.apiKey,
    apiUrl: server,
    hostname: latest?.hostname || hostname(),
  });
  rmSync(pending, { force: true });
  return true;
}
// A CLI child has one proxy environment. Split independent operations when PAC
// selects different routes, including requests to distinct paths on one host.
function separate(command, args) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [import.meta.filename, command],
      { timeout: 150000, maxBuffer: 32 * 1024 * 1024 },
      (err, out) => {
        if (err) return reject(err);
        try {
          const reply = JSON.parse(out.split("\nVUL:").at(-1));
          if (reply.error) reject(Error(reply.error));
          else resolve(reply.result);
        } catch (e) {
          reject(e);
        }
      },
    );
    child.stdin.on("error", reject);
    child.stdin.end(JSON.stringify(args));
  });
}
async function dashboard(opts) {
  if (!linked) throw Error("请先登录");
  if (opts.scope && opts.scope !== scope) throw Error("账号已切换，请刷新");
  const { usage, activity } = query(opts);
  const get = (path) =>
    getJson(server, config.apiKey, path, { timeoutMs: 30000 });
  if (action === "activity") {
    const result = await get(activity);
    if (accountScope(loadConfig()) !== scope) throw Error("账号已切换，请刷新");
    return result;
  }
  const [data, time] = await Promise.all([
    get(usage),
    (action === "buckets" ? Promise.resolve(null) : get(activity)).catch(
      () => null,
    ),
  ]);
  if (accountScope(loadConfig()) !== scope) throw Error("账号已切换，请刷新");
  if (!Array.isArray(data.buckets)) throw Error("无法识别服务器数据");
  return {
    scope,
    buckets: data.buckets,
    names: data.names,
    activity: time,
  };
}
async function sync(manual) {
  if (!linked) return false;
  const retryPath = join(base, "proxy-retry.json");
  const last = history().at(-1);
  const retry = read(retryPath);
  if (!manual) {
    if (external() || prefs.enabled === false) return false;
    if (
      retry?.scope === scope &&
      retry.last === last?.endedAt &&
      Date.now() < retry.expires
    ) {
      if ((await proxyReachable(process.env)) === false) return false;
    } else if (
      !shouldSync({
        linked,
        enabled: prefs.enabled,
        external: false,
        now: Date.now(),
        last: Date.parse(last?.endedAt),
      })
    )
      return false;
  }
  rmSync(retryPath, { force: true });
  try {
    launch(cli, ["sync", "--no-daemon"], 600000);
  } catch (error) {
    if (!manual && !retry && (await proxyReachable(process.env)) === false) {
      write(retryPath, {
        scope,
        last: history().at(-1)?.endedAt,
        expires: Date.now() + 1800000,
      });
    }
    throw error;
  }
  return true;
}
async function main(action, payload) {
  if (!routed && action === "usage") {
    const [report, time] = await Promise.all([
      separate("buckets", { scope, ...payload }),
      separate("activity", { scope, ...payload }).catch(() => null),
    ]);
    return { ...report, activity: time };
  }
  if (!routed && action === "quota" && payload.length > 1) {
    return (
      await Promise.all(
        [...new Set(payload.filter((id) => Object.hasOwn(providers, id)))].map(
          (id) =>
            separate("quota", [id]).catch(() => [
              {
                id,
                status: "unsupported",
                message: "代理或额度查询不可用",
                meters: [],
              },
            ]),
        ),
      )
    ).flat();
  }
  if (
    !routed &&
    ![
      "sources",
      "status",
      "web",
      "auto",
      "takeover",
      "restore",
      "cancel",
    ].includes(action)
  )
    throw Error("无法跟随桌面代理");
  switch (action) {
    case "reset":
      if (
        !linked ||
        payload !== scope ||
        !patchConfig(config.apiKey, {
          apiKey: undefined,
          lastUploadProject: undefined,
          lastUploadProjectApiUrl: undefined,
        })
      )
        throw Error();
      rmSync(pending, { force: true });
      return true;
    case "credential":
      if (payload?.remove === true) {
        secret("clear");
        rmSync(credentialFile, { force: true });
        return true;
      }
      if (
        !["bigmodel", "zai"].includes(payload?.region) ||
        typeof payload.key !== "string" ||
        !/^\S{1,1024}$/.test(payload.key.trim())
      )
        throw Error();
      secret(
        "store",
        JSON.stringify({ region: payload.region, key: payload.key.trim() }),
      );
      write(credentialFile, { region: payload.region });
      return true;
    case "status":
      return status(payload?.skipQuotas);
    case "sources": {
      if (payload) {
        const { source, path, remove } = payload;
        if (
          !linked ||
          !EXTRA_ROOT_SOURCES.includes(source) ||
          typeof path !== "string" ||
          !/^([~])?\//.test(path) ||
          typeof remove !== "boolean"
        )
          throw Error("目录参数无效");
        launch(cli, [
          "config",
          remove ? "remove-root" : "add-root",
          source,
          path,
        ]);
      }
      return {
        supported: EXTRA_ROOT_SOURCES,
        roots: JSON.parse(launch(cli, ["config", "roots"])),
        sources: JSON.parse(launch(cli, ["source", "discover", "--json"]))
          .sources,
      };
    }
    case "activity":
    case "buckets":
    case "usage":
      return dashboard(payload);
    case "login":
      return login(payload === true);
    case "poll":
      return poll();
    case "cancel":
      rmSync(pending, { force: true });
      return true;
    case "web":
      open(
        server.replace(/\/$/, "") + (payload === "rank" ? "/rank" : "/usage"),
      );
      return true;
    case "auto":
      write(settings, { ...prefs, enabled: payload === true });
      return true;
    case "takeover":
      if (!linked || !isDaemonInstalled()) throw Error("未找到 CLI 服务");
      run("/usr/bin/systemctl", [
        "--user",
        "disable",
        "--now",
        "vibe-usage.service",
      ]);
      write(settings, { enabled: true, managed: true });
      return true;
    case "restore":
      if (!prefs.managed) throw Error("未接管 CLI");
      run("/usr/bin/systemctl", [
        "--user",
        "enable",
        "--now",
        "vibe-usage.service",
      ]);
      write(settings, { enabled: false, managed: false });
      return true;
    case "tick":
      return sync(false);
    case "sync":
      return sync(true);
    case "check":
      await checkForUpdate({ dir, now: payload === true });
      return true;
    case "claude":
      return (await import("./claude.mjs")).liveClaude();
    case "codex":
      return (await import("./codex.mjs")).liveCodex();
    case "quota": {
      const ids = payload.filter((x) =>
        [
          "kimi-code",
          "zcode",
          "cursor",
          "grok",
          "antigravity",
          "opencode-go",
        ].includes(x),
      );
      if (!ids.length) return [];
      if (region && ids.includes("zcode")) {
        if (ids.length > 1)
          return (
            await Promise.all(
              ids.map((id) =>
                separate("quota", [id]).catch(() => [
                  {
                    id,
                    status: "unavailable",
                    meters: [],
                    message: "读取额度失败",
                  },
                ]),
              ),
            )
          ).flat();
        const saved = JSON.parse(secret("lookup"));
        if (saved.region !== region || !saved.key) throw Error();
        delete process.env.BIGMODEL_API_KEY;
        delete process.env.Z_AI_API_KEY;
        process.env[
          region === "bigmodel" ? "BIGMODEL_API_KEY" : "Z_AI_API_KEY"
        ] = saved.key;
      }
      return JSON.parse(
        launch(
          cli,
          [
            "quota",
            "fetch",
            "--json",
            ...ids.flatMap((id) => ["--product", id]),
          ],
          120000,
        ),
      ).products;
    }
    case "cursor":
      launch(cli, ["login", "cursor"], 300000);
      return true;
    case "doctor":
      return JSON.parse(launch(cli, ["doctor", "--json"], 120000));
    default:
      throw Error("未知操作");
  }
}
const action = process.argv[2];
const payload = JSON.parse(readFileSync(0, "utf8"));
const domains = {
  codex: ["https://chatgpt.com/", "https://auth.openai.com/"],
  claude: ["https://api.anthropic.com/"],
  check: ["https://registry.npmjs.org/@vibe-cafe/vibe-usage/latest"],
  usage: [server + "/api/usage", server + "/api/usage/activity"],
  login: [server + "/api/usage/device/code"],
  poll: [server + "/api/usage/device/poll"],
  tick: [server + "/api/usage/ingest"],
  sync: [server + "/api/usage/ingest"],
  cursor: ["https://api2.cursor.sh/"],
  doctor: [server, "https://registry.npmjs.org/"],
};
const providers = {
  "kimi-code": "https://api.kimi.com/",
  cursor: "https://api2.cursor.sh/",
  grok: "https://cli-chat-proxy.grok.com/",
  zcode:
    region === "bigmodel" || (!region && process.env.BIGMODEL_API_KEY)
      ? "https://open.bigmodel.cn/"
      : "https://api.z.ai/",
  antigravity: "https://daily-cloudcode-pa.googleapis.com/",
  "opencode-go": "https://opencode.ai/",
};
const targets =
  action === "quota"
    ? payload.map((id) => providers[id]).filter(Boolean)
    : (domains[action] ?? []);
let routed = false;
try {
  let addresses = targets;
  if (["usage", "activity", "buckets"].includes(action)) {
    const paths = query(payload);
    addresses = (
      action === "usage"
        ? [paths.usage, paths.activity]
        : [action === "activity" ? paths.activity : paths.usage]
    ).map((path) => new URL(path, server).href);
  }
  routed = desktopProxy(process.env, undefined, addresses);
  setupEnvProxy();
  setupSystemProxy();
  const result = await main(action, payload);
  process.stdout.write("\nVUL:" + JSON.stringify({ result }));
} catch (e) {
  const errors = {
    credential: "无法更新 ZCode 密钥，请检查系统密钥环和 secret-tool",
    reset: "账号已变更，请重新确认",
    sources: "目录操作失败，请检查目录类型、路径和读取权限",
    usage: "读取失败，请检查网络与账号",
    login: "无法发起登录，请检查网络与浏览器",
    poll: "审批未通过或验证超时",
    sync: "同步失败，请查看同步历史",
    takeover: "无法停用原 CLI 服务，请检查 systemd",
    quota: "读取额度失败",
  };
  process.stdout.write(
    "\nVUL:" +
      JSON.stringify({
        error: !routed
          ? "无法跟随系统代理，请配置 HTTPS_PROXY 后重试"
          : e.statusCode === 401
            ? "登录已失效，请重新链接"
            : (errors[action] ?? "操作失败，请检查网络或运行诊断"),
      }),
  );
}
