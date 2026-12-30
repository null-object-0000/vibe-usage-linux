import { rollup } from "rollup";
import { readFileSync } from "node:fs";

// Expand only expressions whose literal directory and extension constrain the
// candidates. The expression itself runs later, once, inside the skin iframe.
function parts(node) {
  if (node.type === "Literal" && typeof node.value === "string")
    return [node.value];
  if (node.type === "TemplateLiteral")
    return node.quasis.flatMap((part, i) =>
      i ? [null, part.value.cooked] : [part.value.cooked],
    );
  if (node.type === "BinaryExpression" && node.operator === "+")
    return [...parts(node.left), ...parts(node.right)];
  return [null];
}

function relativeKey(source, importer) {
  if (!/^\.\.?\//.test(source) || /[\\\0]/.test(source)) throw Error();
  const segments = importer.split("/").slice(0, -1);
  for (const part of source.split(/[?#]/)[0].split("/")) {
    if (part === "..") {
      if (!segments.length) throw Error();
      segments.pop();
    } else if (part && part !== ".") segments.push(part);
  }
  return segments.join("/");
}

function expandImports(ast, code, importer, files, budget) {
  const stack = [ast],
    edits = [];
  while (stack.length) {
    const node = stack.pop();
    if (node.type === "ImportExpression" && node.source.type !== "Literal") {
      const pattern = parts(node.source);
      const start = pattern[0],
        end = pattern.at(-1);
      if (
        !start ||
        !end ||
        !/\.m?js$/i.test(end) ||
        !/^\.\.?\//.test(start) ||
        node.options
      )
        throw Error();
      const dir = start.slice(0, start.lastIndexOf("/") + 1);
      const prefix = relativeKey(dir + "_", importer).slice(0, -1);
      const cases = [];
      for (const file of files.keys()) {
        if (!file.startsWith(prefix)) continue;
        const path = dir + file.slice(prefix.length);
        if (!path.startsWith(start) || !path.endsWith(end)) continue;
        const name = JSON.stringify(path);
        budget.refs++;
        budget.bytes += name.length * 2 + 32;
        if (budget.refs > 4000 || budget.bytes > 5242880) throw Error();
        cases.push("case " + name + ":return import(" + name + ");");
      }
      if (!cases.length) throw Error();
      const expression = code.slice(node.source.start, node.source.end);
      edits.push([
        node.start,
        node.end,
        "((key)=>{switch(key){" +
          cases.join("") +
          "default:return Promise.reject(new TypeError('皮肤包中没有该模块'))}})(" +
          expression +
          ")",
      ]);
      continue;
    }
    for (const v of Object.values(node)) {
      if (Array.isArray(v)) {
        for (const item of v) if (item?.type) stack.push(item);
      } else if (v?.type) stack.push(v);
    }
  }
  if (!edits.length) return null;
  const result = [];
  let cursor = 0;
  for (const [start, end, text] of edits.sort((a, b) => a[0] - b[0])) {
    result.push(code.slice(cursor, start), text);
    cursor = end;
  }
  return result.join("") + code.slice(cursor);
}

// This function is serialized into the sandboxed document, never invoked by
// the compiler. System.register lets us defer side effects without eval, blob
// URLs, or granting the iframe access to another origin.
function skinRuntime() {
  const records = new Map();
  function register(name, deps, declare) {
    records.set(name, {
      deps,
      declare,
      namespace: Object.create(null),
      listeners: [],
    });
  }
  function link(name) {
    const record = records.get(name);
    if (!record) throw new TypeError("未知皮肤模块");
    if (record.linked) return record;
    record.linked = true;
    const publish = (key, value) => {
      const updates = typeof key === "string" ? { [key]: value } : key;
      let changed = false;
      for (const [field, next] of Object.entries(updates)) {
        if (
          !Object.hasOwn(record.namespace, field) ||
          !Object.is(record.namespace[field], next)
        ) {
          record.namespace[field] = next;
          changed = true;
        }
      }
      if (changed)
        for (const notify of record.listeners) notify(record.namespace);
      return value;
    };
    const { setters = [], execute } = record.declare(publish, {
      import: load,
      meta: { url: "skin:/" + name.slice(2) },
    });
    record.execute = execute;
    record.deps.forEach((dep, i) => {
      const child = link(dep);
      if (setters[i]) {
        child.listeners.push(setters[i]);
        setters[i](child.namespace);
      }
    });
    return record;
  }
  async function load(name, parents = new Set()) {
    const record = link(name);
    if (parents.has(name)) return record.namespace;
    if (!record.ready)
      record.ready = Promise.resolve().then(async () => {
        const path = new Set(parents).add(name);
        for (const dep of record.deps) await load(dep, path);
        await record.execute();
      });
    await record.ready;
    return record.namespace;
  }
  return { register, load };
}

function lazyBundle(output) {
  const entry = output.find((chunk) => chunk.isEntry);
  if (!entry || output.some((chunk) => chunk.type !== "chunk")) throw Error();
  const bindings = output.map(
    (chunk) =>
      "((System)=>{" +
      chunk.code +
      "\n})({register:(...args)=>runtime.register(" +
      JSON.stringify("./" + chunk.fileName) +
      ",...args)});",
  );
  return (
    "const runtime=(" +
    skinRuntime.toString() +
    ")();\n" +
    bindings.join("\n") +
    "\nawait runtime.load(" +
    JSON.stringify("./" + entry.fileName) +
    ");"
  );
}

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
  const budget = { refs: 0, bytes: 0 };
  let dynamic = false;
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
          if (!ids.has(importer)) fail();
          const key = relativeKey(source, ids.get(importer));
          if (!graph.has(key)) fail();
          return virtual(key);
        },
        transform(code, id) {
          if (id === main || !code.includes("import")) return null;
          return expandImports(
            this.parse(code),
            code,
            ids.get(id),
            graph,
            budget,
          );
        },
        resolveDynamicImport(source, importer) {
          dynamic = true;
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
      format: dynamic ? "system" : "es",
      entryFileNames: "main.js",
      chunkFileNames: "part-[hash].js",
    });
    const code = dynamic ? lazyBundle(output) : output[0].code;
    if (Buffer.byteLength(code) > 10485760) fail();
    return code;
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
