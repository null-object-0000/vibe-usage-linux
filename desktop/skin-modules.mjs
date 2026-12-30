import { rollup } from "rollup";
import { readFileSync } from "node:fs";

// All module ids are private virtual ids. Never fall through to Rollup's
// default file resolver or loader, even if the requested file exists on disk.
async function compile({ entries, files }) {
  const fail = () => {
    throw Error("皮肤模块无效");
  };
  const graph = new Map(Object.entries(files));
  if (
    !Array.isArray(entries) ||
    !entries.length ||
    graph.size > 2000 ||
    entries.length > 2000
  )
    fail();
  const main = "\0skin";
  const virtual = (id) => "\0skin/" + id;
  const ids = new Map([...graph.keys()].map((key) => [virtual(key), key]));
  const bundle = await rollup({
    input: main,
    treeshake: false,
    onwarn(w) {
      if (w.code === "UNRESOLVED_IMPORT") fail();
    },
    plugins: [
      {
        name: "local-skin",
        resolveId(source, importer) {
          if (importer === undefined && source === main) return main;
          if (importer === main) {
            if (!graph.has(source)) fail();
            return virtual(source);
          }
          if (
            !ids.has(importer) ||
            !/^\.\.?\//.test(source) ||
            /[\\\0]/.test(source)
          )
            fail();
          const segments = ids.get(importer).split("/").slice(0, -1);
          for (const part of source.split(/[?#]/)[0].split("/")) {
            if (part === "..") {
              if (!segments.length) fail();
              segments.pop();
            } else if (part && part !== ".") segments.push(part);
          }
          const key = segments.join("/");
          if (!graph.has(key)) fail();
          return virtual(key);
        },
        resolveDynamicImport(source, importer) {
          if (typeof source !== "string") fail();
          return this.resolve(source, importer, { skipSelf: false });
        },
        load(id) {
          if (id === main)
            return entries
              .map((key) => "import " + JSON.stringify(key) + ";")
              .join("\n");
          const code = graph.get(ids.get(id));
          if (typeof code !== "string") fail();
          return code;
        },
      },
    ],
  });
  try {
    const { output } = await bundle.generate({
      format: "es",
      inlineDynamicImports: true,
    });
    if (
      output.length !== 1 ||
      output[0].imports.length ||
      output[0].dynamicImports.length ||
      Buffer.byteLength(output[0].code) > 10485760
    )
      fail();
    return output[0].code;
  } finally {
    await bundle.close();
  }
}
try {
  const result = await compile(JSON.parse(readFileSync(0, "utf8")));
  console.log("\nVUL:" + JSON.stringify({ result }));
} catch {
  console.log(
    "\nVUL:" +
      JSON.stringify({
        error: "无法加载皮肤模块，请检查 JS 语法及包内相对导入路径",
      }),
  );
}
