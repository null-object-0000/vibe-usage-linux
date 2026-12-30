import { it, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { unpack } from "./packages";
it("resolves resources in a packaged skin without writing to disk", () => {
  const skin = unpack(
    zipSync({
      "demo/manifest.json": strToU8('{"name":"demo","interfaceVersion":1}'),
      "demo/index.html": strToU8(
        '<link rel="stylesheet" href="theme.css"><script src="app.js"></script>',
      ),
      "demo/theme.css": strToU8('body{background:url("image.png")}'),
      "demo/image.png": new Uint8Array([0, 1, 2]),
      "demo/app.js": strToU8("vibeUsage.onUpdate(render)"),
    }),
  );
  expect(skin.name).toBe("demo");
  expect(skin.html).toContain("data:image/png;base64,AAEC");
  expect(skin.html).toContain("<script>vibeUsage.onUpdate(render)</script>");
});
it("rejects traversal, oversized contents and unsupported interfaces", () => {
  const cases: Record<string, Uint8Array>[] = [
    { "../a": strToU8("x") },
    { huge: new Uint8Array(5242881) },
    { "manifest.json": strToU8('{"interfaceVersion":2}') },
  ];
  for (const files of cases) {
    expect(() =>
      unpack(zipSync(Object.assign({ "index.html": strToU8("test") }, files))),
    ).toThrow();
  }
});
it("applies the upstream entry count and resolves stylesheet-relative assets", () => {
  const pkg = zipSync({
    "index.html": strToU8('<link href="styles/main.css" rel="stylesheet">'),
    "styles/main.css": strToU8("body{background:url(../image.gif)}"),
    "image.gif": new Uint8Array([0, 1]),
  });
  expect(unpack(pkg).html).toContain("data:image/gif;base64,AAE=");
  expect(() =>
    unpack(
      zipSync(
        Object.fromEntries(
          Array.from({ length: 2001 }, (_, i) => [
            i + ".html",
            new Uint8Array(),
          ]),
        ),
      ),
    ),
  ).toThrow(/数量/);
});
it("resolves nested local imports with media conditions and bounds recursive imports", () => {
  const pack = (inner: string) =>
    unpack(
      zipSync({
        "skin/manifest.json": strToU8("{}"),
        "skin/index.html": strToU8('<link rel="stylesheet" href="main.css">'),
        "skin/main.css": strToU8(
          '@import "sub/theme.css" screen and (min-width: 40px);',
        ),
        "skin/sub/theme.css": strToU8(inner),
        "skin/bg.css": strToU8("body{background:url(dot.png)}"),
        "skin/dot.png": new Uint8Array([1, 2, 3]),
      }),
    );
  expect(pack("@import url(../bg.css);").html).toContain(
    "@media screen and (min-width: 40px){body{background:url(data:image/png;base64,AQID)}",
  );
  expect(() => pack('@import "../main.css";')).toThrow(/循环/);
  expect(() => pack('@import "../../outside.css";')).toThrow(/超出/);
  expect(() => pack('@import "https://example.com/x.css";')).toThrow(/包内/);
});
import { skinSize } from "./packages";
it("preserves manifest sizes and rejects unknown required capabilities", () => {
  const packaged = (options: object) =>
    unpack(
      zipSync({
        "manifest.json": strToU8(JSON.stringify(options)),
        "index.html": strToU8("<main></main>"),
      }),
    );
  expect(
    skinSize(packaged({ width: 360, height: 244, requires: ["storage"] }).html),
  ).toEqual({ width: 360, height: 244 });
  for (const bad of [
    { width: 319 },
    { width: 721 },
    { height: -1 },
    { requires: ["unknown"] },
  ])
    expect(() => packaged(bad)).toThrow();
});
import { watchedSkin } from "./packages";
it("assembles watched files with the same checks as imported packages", async () => {
  const files = {
    "index.html": btoa('<link rel="stylesheet" href="css/app.css">'),
    "css/app.css": btoa("body{color:red}"),
  };
  expect(await watchedSkin(files)).toContain("<style>body{color:red}</style>");
  expect(
    await watchedSkin({ ...files, "css/app.css": btoa("body{color:blue}") }),
  ).toContain("color:blue");
  await expect(watchedSkin({ ...files, "../escape": "" })).rejects.toThrow();
  expect(await watchedSkin(null)).toBeNull();
});
it("collects module entries under the manifest root without including sibling files", () => {
  const pkg = unpack(
    zipSync({
      "pkg/manifest.json": strToU8('{"entry":"views/panel.html"}'),
      "pkg/views/panel.html": strToU8(
        '<script type="module" src="../main.mjs"></script><script type=module>import "./b.js"</script>',
      ),
      "pkg/main.mjs": strToU8("import './views/b.js'"),
      "pkg/views/b.js": strToU8("export const b=1"),
      "other.js": strToU8("unrelated"),
    }),
  );
  expect(pkg.modules?.entries[0]).toBe("main.mjs");
  expect(pkg.modules?.entries[1]).toMatch(/^views\/panel.html.inline-/);
  expect(pkg.modules?.files["other.js"]).toBeUndefined();
  expect(pkg.modules?.files["views/b.js"]).toContain("export");
});
it("ignores Finder metadata and preserves versioned SVG fragments", () => {
  const pkg = unpack(
    zipSync({
      "__MACOSX/manifest.json": strToU8("bad"),
      "theme/manifest.json": strToU8("{}"),
      "theme/index.html": strToU8('<img src="logo.svg?v=2#mark">'),
      "theme/logo.svg": strToU8("<svg/>"),
    }),
  );
  expect(pkg.html).toContain("data:image/svg+xml;base64,PHN2Zy8+#mark");
});
it("limits resources separately and rejects conflicting directory prefixes", () => {
  const contents = Object.fromEntries(
    Array.from({ length: 199 }, (_, i) => [i + ".txt", new Uint8Array()]),
  );
  const pack = (files: Record<string, Uint8Array>) =>
    unpack(zipSync({ "index.html": strToU8("ok"), ...files }));
  expect(pack(contents).html).toContain("ok");
  expect(() => pack({ ...contents, "extra.js": new Uint8Array() })).toThrow(
    /200/,
  );
  for (const path of ["CSS/b.css", "css"])
    expect(() =>
      pack({ "css/a.css": new Uint8Array(), [path]: new Uint8Array() }),
    ).toThrow(/冲突/);
});

import { packageFetch } from "./skinResources";
it("serves only relative GET requests from the selected package", async () => {
  const read = packageFetch("views/main.html", [
    ["data/a b.json", "application/json", btoa('{"value":42}')],
    ["data/img.png", "image/png", "AAH/"],
  ]);
  const r = await read("../data/a%20b.json?v=1");
  expect(r.headers.get("Content-Type")).toBe("application/json");
  expect(await r.json()).toEqual({ value: 42 });
  expect(
    new Uint8Array(await (await read("../data/img.png")).arrayBuffer()),
  ).toEqual(new Uint8Array([0, 1, 255]));
  for (const path of [
    "../../data/img.png",
    "/%2e%2e/data/img.png",
    "../%2e%2e/data/img.png",
    "../data%2fimg.png",
    "https://example.com/",
    "file:///tmp/a",
    "//host/x",
    "missing.txt",
  ])
    await expect(read(path)).rejects.toThrow();
  await expect(read("../data/img.png", { method: "POST" })).rejects.toThrow();
  await expect(
    read("../data/img.png", { signal: AbortSignal.abort() }),
  ).rejects.toThrow();
});
