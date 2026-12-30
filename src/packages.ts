import { packageFetch } from "./skinResources";
import { call } from "./api";
import { unzipSync, strFromU8 } from "fflate";

export const archiveLimit = 20 * 1024 * 1024;
export const packageLimit = 5 * 1024 * 1024;
export const skinActions = [
  "resizeHeight",
  "useDefaultPanel",
  "openWeb",
  "setPeriod",
  "setFilters",
  "syncUsage",
  "refreshQuotas",
  "openSettings",
  "checkForUpdates",
  "quit",
];
export const capabilities = [
  "usage",
  "activity",
  "quota",
  "meta",
  "app",
  "account",
  "sync",
  "storage",
  ...skinActions,
];
function dimensions(width: number, height: number) {
  if (
    !Number.isSafeInteger(width) ||
    width < 320 ||
    width > 720 ||
    !Number.isSafeInteger(height) ||
    height < 1
  )
    throw Error("皮肤宽度须为 320 至 720，高度须为正整数");
  return { width, height };
}
// Keep the manifest dimensions with the editable document through import, library and preview.
export function skinSize(html: string) {
  const match = /^<!-- vibe-usage-size (\d+) (\d+) -->/.exec(html);
  if (match) {
    try {
      return dimensions(Number(match[1]), Number(match[2]));
    } catch {
      /* edited HTML */
    }
  }
  return { width: 520, height: 200 };
}
const mime: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  svg: "image/svg+xml",
  gif: "image/gif",
  webp: "image/webp",
  ttf: "font/ttf",
  otf: "font/otf",
  woff2: "font/woff2",
  woff: "font/woff",
};
const resourceTypes: Record<string, string> = {
  ...mime,
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  json: "application/json",
  txt: "text/plain",
  md: "text/markdown",
};
function encode(bytes: Uint8Array) {
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}
function validate() {
  const paths = new Map<
    string,
    { name: string; dir: boolean; explicit: boolean }
  >();
  let total = 0,
    entries = 0,
    resources = 0;
  return (name: string, size: number) => {
    if (
      ++entries > 2000 ||
      !name ||
      new TextEncoder().encode(name).length >= 4096 ||
      name.split("/").length > 34 ||
      /^(?:\/|[A-Za-z]:)|[\\\x00]|(^|\/)\.\.?(\/|$)|\/\//.test(name) ||
      name
        .split("/")
        .some((part) =>
          ["__proto__", "constructor", "prototype"].includes(part),
        ) ||
      !Number.isSafeInteger(size) ||
      size < 0
    )
      throw Error("皮肤包路径、数量或大小不符合要求");
    const parts = name.replace(/\/$/, "").split("/");
    if (
      parts.some(
        (p) => p.startsWith(".") || p === "__MACOSX" || p === "node_modules",
      )
    )
      return false;
    const directory = name.endsWith("/");
    if (!directory && (++resources > 200 || (total += size) > packageLimit))
      throw Error("皮肤包资源数量超过 200 个或大小超过 5 MiB");
    let prefix = "";
    for (const [i, part] of parts.entries()) {
      prefix += (i ? "/" : "") + part;
      const key = prefix.normalize("NFC").toLowerCase();
      const prev = paths.get(key),
        explicit = i === parts.length - 1,
        dir = directory || !explicit;
      if (
        prev &&
        (prev.name !== prefix ||
          !prev.dir ||
          !dir ||
          (prev.explicit && explicit))
      )
        throw Error("皮肤包路径冲突");
      if (!prev || explicit) paths.set(key, { name: prefix, dir, explicit });
    }
    return !directory;
  };
}
export function unpack(bytes: Uint8Array) {
  if (bytes.length > archiveLimit) throw Error("压缩包超过 20 MiB");
  const check = validate();
  return assemble(
    unzipSync(bytes, {
      filter: (f) => {
        return check(f.name, f.originalSize);
      },
    }),
  );
}
export async function folder(files: File[]) {
  const check = validate(),
    sources: Record<string, Uint8Array> = Object.create(null);
  for (const file of files) {
    const path = file.webkitRelativePath.split("/").slice(1).join("/");
    if (!check(path, file.size)) continue;
    sources[path] = new Uint8Array(await file.arrayBuffer());
  }
  return assemble(sources);
}
function assemble(files: Record<string, Uint8Array>) {
  const names = Object.keys(files);
  const manifest = Object.hasOwn(files, "manifest.json")
    ? "manifest.json"
    : names.find((k) => /^(?:[^/]+\/)?manifest\.json$/.test(k));
  const root = manifest?.slice(0, -13) ?? "";
  const meta = manifest ? JSON.parse(strFromU8(files[manifest])) : {};
  if (meta.interfaceVersion !== undefined && meta.interfaceVersion !== 1)
    throw Error("不支持的皮肤接口");
  if (
    meta.requires !== undefined &&
    (!Array.isArray(meta.requires) ||
      meta.requires.some((item: string) => !capabilities.includes(item)))
  )
    throw Error("皮肤要求的能力暂不支持");
  const size = dimensions(meta.width ?? 520, meta.height ?? 200);
  const entry = root + (meta.entry ?? "index.html");
  if (!Object.hasOwn(files, entry) || !entry.endsWith(".html"))
    throw Error("未找到皮肤入口");
  function resolve(path: string, from: string) {
    const parts = from.slice(root.length).split("/").slice(0, -1);
    for (const chunk of path.split(/[?#]/)[0].split("/")) {
      if (chunk === "..") {
        if (!parts.length) throw Error("资源超出皮肤目录");
        parts.pop();
      } else if (chunk && chunk !== ".") parts.push(chunk);
    }
    const key = root + parts.join("/");
    if (!Object.hasOwn(files, key)) throw Error("缺少资源 " + path);
    return key;
  }
  let budget = packageLimit * 2;
  function consume(n: number) {
    if ((budget -= n) < 0) throw Error("皮肤引用的资源过多");
  }
  function data(path: string, from: string) {
    const bytes = files[resolve(path, from)];
    const type = mime[path.split(/[?#]/)[0].split(".").pop()!.toLowerCase()];
    if (!type) throw Error("资源格式不支持");
    consume(bytes.length * 1.35);
    return (
      "data:" +
      type +
      ";base64," +
      encode(bytes) +
      (path.match(/#.*$/)?.[0] ?? "")
    );
  }
  function inline(text: string, from: string) {
    return text.replace(
      /(url\(\s*["']?|<img\b[^>]*?\bsrc=["'])([^"'():<>]+\.(?:png|jpe?g|gif|svg|webp|ttf|otf|woff2?)(?:[?#][^"'()<>\s]*)?)(?=["')])/gi,
      (_, prefix, path) => prefix + data(path, from),
    );
  }
  function code(path: string) {
    consume(files[path].length);
    return strFromU8(files[path]);
  }
  function styles(path: string, parents: string[] = []): string {
    if (parents.includes(path) || parents.length >= 32)
      throw Error("样式表循环引用或嵌套过深");
    if (!/\.css$/i.test(path)) throw Error("仅支持包内 CSS 样式表");
    const css = inline(code(path), path);
    return css.replace(
      /\/\*[\s\S]*?\*\/|@import\s+(?:url\(\s*(?:"([^"]+)"|'([^']+)'|([^\s)]+))\s*\)|"([^"]+)"|'([^']+)')\s*([^;{}]*);/gi,
      (match, a, b, c, d, e, media) => {
        if (match.startsWith("/*")) return match;
        const source = a || b || c || d || e;
        if (/^(?:[a-z]+:|\/)/i.test(source))
          throw Error("仅支持包内 CSS 样式表");
        consume(32);
        const child = styles(resolve(source, path), [...parents, path]);
        return media.trim() ? "@media " + media + "{" + child + "}" : child;
      },
    );
  }
  const entries: string[] = [];
  const sources: Record<string, string> = Object.create(null);
  const marker = "<!-- module-" + crypto.randomUUID() + " -->";
  const html = inline(code(entry), entry)
    .replace(
      /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi,
      (tag, attrs, body) => {
        if (
          !/(?:^|\s)type\s*=\s*(?:"module"|'module'|module)(?=\s|$)/i.test(
            attrs,
          )
        )
          return tag;
        const src = /(?:^|\s)src\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s]+))/i.exec(
          attrs,
        );
        if (src) {
          const path = src[1] || src[2] || src[3];
          if (/^(?:[a-z]+:|\/)/i.test(path)) throw Error("仅支持包内模块");
          entries.push(resolve(path, entry).slice(root.length));
        } else {
          const key =
            entry.slice(root.length) + ".inline-" + crypto.randomUUID() + ".js";
          sources[key] = body;
          entries.push(key);
        }
        return entries.length === 1 ? marker : "";
      },
    )
    .replace(
      /<link\b(?=[^>]*\brel=["']stylesheet["'])[^>]*\bhref=["']([^"']+)["'][^>]*>/gi,
      (_, src) => {
        const css = resolve(src, entry);
        return (
          "<style>" +
          styles(css).replace(/<\/style/gi, "<\\/style") +
          "</style>"
        );
      },
    )
    .replace(
      /<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
      (_, before, src, after) => {
        const attrs = (before + after).trim();
        return (
          "<script" +
          (attrs ? " " + attrs : "") +
          ">" +
          code(resolve(src, entry)).replace(/<\/script/gi, "<\\/script") +
          "</script>"
        );
      },
    );
  if (entries.length)
    for (const key of names) {
      if (key.startsWith(root) && /\.m?js$/i.test(key))
        sources[key.slice(root.length)] = code(key);
    }
  let loader = "";
  if (
    /\bfetch\b/.test(html) ||
    Object.values(sources).some((code) => /\bfetch\b/.test(code))
  ) {
    const assets = [];
    for (const key of names) {
      if (!key.startsWith(root)) continue;
      const ext = key.split(".").pop()!.toLowerCase();
      if (Object.hasOwn(resourceTypes, ext))
        assets.push([
          key.slice(root.length),
          resourceTypes[ext],
          encode(files[key]),
        ]);
    }
    const args = JSON.stringify([entry.slice(root.length), assets]).replaceAll(
      "<",
      "\\u003c",
    );
    loader =
      "<script>window.fetch=(" +
      packageFetch.toString() +
      ")(..." +
      args +
      ");</script>\n";
    if (new TextEncoder().encode(loader + html).length > packageLimit * 2)
      throw Error("皮肤引用的资源过多");
  }
  return {
    modules: entries.length ? { marker, entries, files: sources } : undefined,
    html:
      "<!-- vibe-usage-size " +
      size.width +
      " " +
      size.height +
      " -->\n" +
      loader +
      html,
    name: typeof meta.name === "string" ? meta.name : "",
  };
}

export async function materialize(item: ReturnType<typeof assemble>) {
  if (!item.modules) return { name: item.name, html: item.html };
  const { marker, ...graph } = item.modules;
  const js = await call<string>("skinModules", graph);
  const html = item.html.replace(
    marker,
    () =>
      '<script type="module">' +
      js.replace(/<\/script/gi, "<\\/script") +
      "</script>",
  );
  if (new TextEncoder().encode(html).length > packageLimit * 2)
    throw Error("皮肤引用的资源过多");
  return { name: item.name, html };
}

export type SkinRead = string | Record<string, string> | null;
export async function watchedSkin(raw: SkinRead) {
  if (raw === null || typeof raw === "string") return raw;
  const check = validate(),
    sources: Record<string, Uint8Array> = Object.create(null);
  for (const [key, base64] of Object.entries(raw)) {
    const bytes = atob(base64);
    if (!check(key, bytes.length)) continue;
    sources[key] = Uint8Array.from(bytes, (c) => c.charCodeAt(0));
  }
  return (await materialize(assemble(sources))).html;
}
