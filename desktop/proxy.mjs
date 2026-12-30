import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { isIP } from "node:net";

function setting(schema, key) {
  return execFileSync(
    "/usr/bin/gsettings",
    ["get", "org.gnome.system.proxy" + schema, key],
    { encoding: "utf8", timeout: 2000, stdio: ["ignore", "pipe", "ignore"] },
  )
    .trim()
    .replace(/^'|'$/g, "");
}

export function desktopProxy(env = process.env, get = setting, targets = []) {
  if (
    [
      "https_proxy",
      "http_proxy",
      "all_proxy",
      "HTTPS_PROXY",
      "HTTP_PROXY",
      "ALL_PROXY",
    ].some((key) => env[key]?.trim())
  )
    return true;
  let mode;
  try {
    mode = get("", "mode");
  } catch {
    return true;
  }
  if (mode === "none") return true;
  if (mode === "auto") return pacRoute(env, targets, get);
  if (mode !== "manual") return false;
  try {
    if (get(".http", "use-authentication") === "true") return false;
    function endpoint(schema) {
      const host = get(schema, "host"),
        port = Number(get(schema, "port"));
      if (!host || !Number.isInteger(port) || port < 1 || port > 65535)
        return "";
      if (!isIP(host) && !/^[a-zA-Z0-9.-]+$/.test(host)) return "";
      return (
        (schema === ".socks" ? "socks5h" : "http") +
        "://" +
        (isIP(host) === 6 ? "[" + host + "]" : host) +
        ":" +
        port
      );
    }
    const plain = endpoint(".http"),
      same = get("", "use-same-proxy") === "true";
    const secure = (same && plain) || endpoint(".https") || endpoint(".socks");
    if (!secure) return false;
    const bypass = Array.from(
      get("", "ignore-hosts").matchAll(/'([a-zA-Z0-9.:_-]+)'/g),
      (m) => m[1],
    );
    env.NO_PROXY = env.no_proxy =
      env.no_proxy ||
      env.NO_PROXY ||
      ["localhost", "127.0.0.1", "::1", ...bypass].join(",");
    env.HTTPS_PROXY = env.https_proxy = secure;
    env.HTTP_PROXY = env.http_proxy = plain || secure;
    return true;
  } catch {
    return false;
  }
}

// Resolve through GLib. Never execute a downloaded PAC script in Node.
export function pacLookup(pac, url) {
  const location = new URL(pac);
  let source;
  if (location.protocol === "file:") {
    const st = statSync(location);
    if (!st.isFile() || st.size > 1048576) throw Error("PAC 文件不可用");
    source = readFileSync(location, "utf8");
  } else {
    source = execFileSync(
      process.execPath,
      [join(import.meta.dirname, "pac-source.mjs"), pac],
      {
        timeout: 7500,
        encoding: "utf8",
        maxBuffer: 1048576,
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
  }
  // GLib also returns direct:// for a failed evaluation. Tag a deliberate DIRECT
  // before handing the script to the system process, so failures stay blocked.
  const dir = mkdtempSync(join(tmpdir(), "vibe-pac-"));
  try {
    const path = join(dir, "route.pac");
    writeFileSync(
      path,
      source +
        `
;var originalVibeLookup=FindProxyForURL;
 FindProxyForURL=function(url,host){
 var first=String(originalVibeLookup(url,host)).split(";")[0].trim();
 return first.toUpperCase()==="DIRECT"?"PROXY explicit-direct.invalid:47819":first;
 };`,
      { mode: 0o600 },
    );
    return systemLookup(pathToFileURL(path).href, url);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
function systemLookup(pac, url) {
  if (!["http:", "https:", "file:"].includes(new URL(pac).protocol))
    throw Error("PAC 地址无效");
  const out = execFileSync(
    "/usr/bin/gdbus",
    [
      "call",
      "--session",
      "--dest",
      "org.gtk.GLib.PACRunner",
      "--object-path",
      "/org/gtk/GLib/PACRunner",
      "--method",
      "org.gtk.GLib.PACRunner.Lookup",
      pac,
      url,
    ],
    { timeout: 8000, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  );
  const first = out.match(/^\(\['([^']+)'/u)?.[1];
  if (first === "http://explicit-direct.invalid:47819") return "direct://";
  if (first === "direct://") throw Error("PAC 未返回可验证的路由");
  const proxy = new URL(first);
  if (
    !["http:", "https:", "socks5:", "socks:"].includes(proxy.protocol) ||
    proxy.username ||
    proxy.password
  )
    throw Error("代理不可用");
  return first.replace(/^socks5?:/, "socks5h:");
}
export function pacRoute(env, targets, get, lookup = pacLookup) {
  try {
    const pac = get("", "autoconfig-url");
    if (!pac || !targets.length) return false;
    const replies = [...new Set(targets.map((url) => lookup(pac, url)))];
    if (replies.length !== 1) return false;
    if (replies[0] !== "direct://") {
      env.https_proxy =
        env.HTTPS_PROXY =
        env.http_proxy =
        env.HTTP_PROXY =
          replies[0];
      env.NO_PROXY = env.no_proxy = "localhost,127.0.0.1,::1";
    }
    return true;
  } catch {
    return false;
  }
}

// Only probe the configured proxy after a failed upload. No credentials or
// application data are sent by this TCP reachability check.
export async function proxyReachable(env, connect) {
  const url =
    env.https_proxy || env.HTTPS_PROXY || env.all_proxy || env.ALL_PROXY;
  if (!url) return null;
  try {
    const proxy = new URL(url);
    const port = Number(
      proxy.port ||
        { "https:": 443, "http:": 80, "socks5:": 1080, "socks5h:": 1080 }[
          proxy.protocol
        ],
    );
    if (!port) return null;
    const open = connect ?? (await import("node:net")).createConnection;
    return await new Promise((resolve) => {
      const socket = open({
        host: proxy.hostname.replace(/^\[|\]$/g, ""),
        port,
      });
      const done = (ok) => {
        socket.destroy();
        resolve(ok);
      };
      socket.setTimeout(1500, () => done(false));
      socket.once("error", () => done(false));
      socket.once("connect", () => done(true));
    });
  } catch {
    return null;
  }
}
