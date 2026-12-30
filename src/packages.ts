import { unzipSync, strFromU8 } from "fflate";

export const archiveLimit = 20 * 1024 * 1024;
export const packageLimit = 5 * 1024 * 1024;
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
function validate() {
  const paths = new Set<string>();
  let total = 0;
  return (name: string, size: number) => {
    const key = name.normalize("NFC").toLowerCase();
    if (
      paths.has(key) ||
      paths.size >= 2000 ||
      !name ||
      /^(?:\/|[A-Za-z]:)|[\\\x00]|(^|\/)\.\.?(\/|$)|\/\//.test(name) ||
      name
        .split("/")
        .some((part) =>
          ["__proto__", "constructor", "prototype"].includes(part),
        ) ||
      !Number.isSafeInteger(size) ||
      size < 0 ||
      (total += size) > packageLimit
    )
      throw Error("皮肤包路径、数量或大小不符合要求");
    paths.add(key);
  };
}
export function unpack(bytes: Uint8Array) {
  if (bytes.length > archiveLimit) throw Error("压缩包超过 20 MiB");
  const check = validate();
  return assemble(
    unzipSync(bytes, {
      filter: (f) => {
        check(f.name, f.originalSize);
        return !f.name.endsWith("/");
      },
    }),
  );
}
export async function folder(files: File[]) {
  const check = validate(),
    sources: Record<string, Uint8Array> = Object.create(null);
  for (const file of files) {
    const path = file.webkitRelativePath.split("/").slice(1).join("/");
    if (path.split("/").some((x) => x.startsWith("."))) continue;
    check(path, file.size);
    sources[path] = new Uint8Array(await file.arrayBuffer());
  }
  return assemble(sources);
}
function assemble(files: Record<string, Uint8Array>) {
  const names = Object.keys(files);
  const manifest = names.find((k) => /^(?:[^/]+\/)?manifest\.json$/.test(k));
  const root = manifest?.slice(0, -13) ?? "";
  const meta = manifest ? JSON.parse(strFromU8(files[manifest])) : {};
  if (meta.interfaceVersion !== undefined && meta.interfaceVersion !== 1)
    throw Error("不支持的皮肤接口");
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
    let raw = "";
    for (let i = 0; i < bytes.length; i += 8192)
      raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return "data:" + type + ";base64," + btoa(raw);
  }
  function inline(text: string, from: string) {
    return text.replace(
      /(url\(\s*["']?|<img\b[^>]*?\bsrc=["'])([^"'():<>]+\.(?:png|jpe?g|gif|svg|webp|ttf|otf|woff2?))(?=["')])/gi,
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
  const html = inline(code(entry), entry)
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
  return { html, name: typeof meta.name === "string" ? meta.name : "" };
}
