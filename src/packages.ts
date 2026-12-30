import { unzipSync, strFromU8 } from "fflate";
const limit = 2 * 1024 * 1024;
export function unpack(bytes: Uint8Array) {
  if (bytes.length > limit) throw Error("压缩包超过 2 MiB");
  let total = 0,
    count = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (
        ++count > 128 ||
        !f.name ||
        /^(?:\/|[A-Za-z]:)|[\\\x00]|(^|\/)\.\.(\/|$)/.test(f.name) ||
        (total += f.originalSize) > limit
      )
        throw Error("皮肤包路径或大小不符合要求");
      return !f.name.endsWith("/");
    },
  });
  const manifest = Object.keys(files).find((k) =>
    /^(?:[^/]+\/)?manifest\.json$/.test(k),
  );
  const root = manifest?.slice(0, -13) ?? "";
  const meta = manifest ? JSON.parse(strFromU8(files[manifest])) : {};
  if (meta.interfaceVersion !== undefined && meta.interfaceVersion !== 1)
    throw Error("不支持的皮肤接口");
  const entry = root + (meta.entry ?? "index.html");
  if (!Object.hasOwn(files, entry) || !entry.endsWith(".html"))
    throw Error("未找到皮肤入口");
  const asset = (path: string) => {
    const key = root + path.replace(/^\.\//, "");
    if (!Object.hasOwn(files, key)) throw Error("缺少资源 " + path);
    return files[key];
  };
  const html = strFromU8(files[entry])
    .replace(
      /<script\s+src=["']([^"']+)["']\s*><\/script>/gi,
      (_, src) => "<script>" + strFromU8(asset(src)) + "</script>",
    )
    .replace(
      /<link\s+rel=["']stylesheet["']\s+href=["']([^"']+)["']\s*\/?>/gi,
      (_, src) => "<style>" + strFromU8(asset(src)) + "</style>",
    );
  const mime: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    svg: "image/svg+xml",
    webp: "image/webp",
    ttf: "font/ttf",
    woff2: "font/woff2",
    woff: "font/woff",
  };
  let size = html.length;
  const result = html.replace(
    /(url\(\s*["']?|<img\s+src=["'])([\w./-]+\.(png|jpe?g|svg|webp|ttf|woff2?))(?=["')])/gi,
    (_, prefix, path, ext) => {
      const data = asset(path);
      if ((size += data.length * 1.35) > limit) throw Error("皮肤资源过大");
      let binary = "";
      for (let i = 0; i < data.length; i += 8192)
        binary += String.fromCharCode(...data.subarray(i, i + 8192));
      return (
        prefix + "data:" + mime[ext.toLowerCase()] + ";base64," + btoa(binary)
      );
    },
  );
  if (result.length > limit) throw Error("皮肤超过 2 MiB");
  return { html: result, name: typeof meta.name === "string" ? meta.name : "" };
}
