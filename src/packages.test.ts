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
it("assembles watched files with the same checks as imported packages", () => {
  const files = {
    "index.html": btoa('<link rel="stylesheet" href="css/app.css">'),
    "css/app.css": btoa("body{color:red}"),
  };
  expect(watchedSkin(files)).toContain("<style>body{color:red}</style>");
  expect(
    watchedSkin({ ...files, "css/app.css": btoa("body{color:blue}") }),
  ).toContain("color:blue");
  expect(() => watchedSkin({ ...files, "../escape": "" })).toThrow();
  expect(watchedSkin(null)).toBeNull();
});
