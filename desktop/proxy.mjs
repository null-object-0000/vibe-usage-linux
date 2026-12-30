import { execFileSync } from "node:child_process";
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

export function desktopProxy(env = process.env, get = setting) {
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
