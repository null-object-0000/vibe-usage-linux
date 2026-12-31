import { createServer } from "node:http";
import { execFile } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  rmSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
const runtime = resolve("src-tauri/runtime");
function sandbox(t) {
  const home = mkdtempSync(join(tmpdir(), "vul-test-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const run = (action, payload = null) => {
    const text = execFileSync(
      join(runtime, "node"),
      [join(runtime, "bridge.mjs"), action],
      {
        input: JSON.stringify(payload),
        encoding: "utf8",
        timeout: 15000,
        env: {
          HOME: home,
          PATH: "/nonexistent",
          XDG_DATA_HOME: home,
          VIBE_USAGE_CONFIG_DIR: join(home, "config"),
        },
      },
    );
    return JSON.parse(text.split("\nVUL:").at(-1)).result;
  };
  return { home, run };
}
test("standalone runtime works without a global Node, CLI or user account", (t) => {
  const { run } = sandbox(t);
  const state = run("status");
  assert.equal(state.linked, false);
  assert.equal(state.version, "0.15.28");
  assert.equal(state.products.length, 6);
  assert.ok(state.products.some((p) => p.id === "antigravity"));
  assert.equal(run("tick"), false);
  assert.equal(run("auto", false), true);
  assert.equal(run("status").enabled, false);
});
test("bundled quota fetch accepts a single product without credentials", (t) => {
  const { home } = sandbox(t);
  const response = JSON.parse(
    execFileSync(
      join(runtime, "node"),
      [
        join(runtime, "cli/bin/vibe-usage.js"),
        "quota",
        "fetch",
        "--json",
        "--product",
        "zcode",
      ],
      {
        env: { HOME: home, PATH: "/nonexistent", VIBE_USAGE_CONFIG_DIR: home },
        encoding: "utf8",
      },
    ),
  );
  assert.equal(response.schemaVersion, 1);
  assert.deepEqual(
    response.products.map(({ id, status }) => [id, status]),
    [["zcode", "missing_credentials"]],
  );
});
test("cached releases must pass the CLI schema check, otherwise use bundled copy", (t) => {
  const { home, run } = sandbox(t);
  const dir = join(home, "vibe-usage-linux/versions/1.0.0");
  mkdirSync(join(dir, "package/bin"), { recursive: true });
  writeFileSync(
    join(dir, "package/package.json"),
    JSON.stringify({ version: "1.0.0", engines: { node: ">=20" } }),
  );
  writeFileSync(join(dir, "complete"), "");
  const bin = join(dir, "package/bin/vibe-usage.js");
  writeFileSync(bin, "process.exit(1)");
  assert.equal(run("status").version, "0.15.28");
  writeFileSync(
    bin,
    "console.log(JSON.stringify({schemaVersion:1,products:[]}))",
  );
  assert.equal(run("status").version, "1.0.0");
});
test("background tick leaves a configured external CLI service alone", (t) => {
  const { home, run } = sandbox(t);
  mkdirSync(join(home, ".config/systemd/user"), { recursive: true });
  writeFileSync(join(home, ".config/systemd/user/vibe-usage.service"), "");
  mkdirSync(join(home, "config"));
  const file = join(home, "config/config.json");
  const original = JSON.stringify({
    apiKey: "test-only",
    apiUrl: "http://127.0.0.1:1",
  });
  writeFileSync(file, original);
  const state = run("status");
  assert.equal(state.external, true);
  assert.equal(JSON.stringify(state).includes("test-only"), false);
  assert.equal(run("tick"), false);
  assert.equal(readFileSync(file, "utf8"), original);
});
test("Claude subprocess sends only initialization and a usage query", (t) => {
  const { home } = sandbox(t);
  const program = join(home, "claude");
  writeFileSync(
    program,
    `#!${runtime}/node
 const readline=require('node:readline').createInterface({input:process.stdin})
 readline.on('line',s=>{
 const q=JSON.parse(s)
 if(q.type!=='control_request'||!['get_usage','initialize'].includes(q.request.subtype))process.exit(1)
 const response=q.request.subtype==='initialize'?{account:{subscriptionType:'Max'}}:{rate_limits:{seven_day:{utilization:22,resets_at:'2028-01-01'}}}
 console.log(JSON.stringify({type:'control_response',response:{subtype:'success',request_id:q.request_id,response}}))
 })`,
    { mode: 0o700 },
  );
  const raw = execFileSync(
    join(runtime, "node"),
    [join(runtime, "bridge.mjs"), "claude"],
    {
      input: "null",
      encoding: "utf8",
      timeout: 8000,
      env: { HOME: home, PATH: home, HTTPS_PROXY: "http://localhost:3128" },
    },
  );
  const q = JSON.parse(raw.split("VUL:").at(-1)).result;
  assert.equal(q?.planLabel, "Max");
  assert.equal(q?.meters[0].utilization, 22);
});
test("unlink only the reviewed account, preserving CLI settings and local files", (t) => {
  const { home, run } = sandbox(t);
  mkdirSync(join(home, "config"));
  const file = join(home, "config/config.json");
  const initial = {
    apiKey: "first",
    apiUrl: "http://127.0.0.1:1",
    hostname: "test",
    lastUploadProject: false,
  };
  writeFileSync(file, JSON.stringify(initial));
  const { scope, project } = run("status");
  assert.equal(project, false);
  writeFileSync(file, JSON.stringify({ ...initial, apiKey: "second" }));
  assert.equal(run("reset", scope), undefined);
  assert.equal(JSON.parse(readFileSync(file)).apiKey, "second");
  assert.equal(run("reset", run("status").scope), true);
  assert.equal(run("status").linked, false);
  assert.deepEqual(JSON.parse(readFileSync(file)), {
    apiUrl: initial.apiUrl,
    hostname: "test",
  });
});
test("an in-flight device approval cannot replace a newly linked account", async (t) => {
  const { home, run } = sandbox(t);
  const file = join(home, "config/config.json");
  mkdirSync(join(home, "config"));
  mkdirSync(join(home, "vibe-usage-linux"));
  let hits = 0;
  const server = createServer((req, res) => {
    hits++;
    writeFileSync(file, JSON.stringify({ ...initial, apiKey: "switched" }));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ apiKey: "obsolete" }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const initial = {
    apiUrl: "http://127.0.0.1:" + server.address().port,
    apiKey: "original",
  };
  writeFileSync(file, JSON.stringify(initial));
  const ticket = {
    code: "test",
    relink: true,
    scope: run("status").scope,
    server: initial.apiUrl,
    until: Date.now() + 30000,
  };
  writeFileSync(
    join(home, "vibe-usage-linux/pending.json"),
    JSON.stringify(ticket),
  );
  const out = await new Promise((resolve, reject) => {
    const child = execFile(
      join(runtime, "node"),
      [join(runtime, "bridge.mjs"), "poll"],
      {
        timeout: 10000,
        env: {
          HOME: home,
          PATH: "/nonexistent",
          XDG_DATA_HOME: home,
          VIBE_USAGE_CONFIG_DIR: join(home, "config"),
        },
      },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
    child.stdin.end("null");
  });
  assert.equal(hits, 1);
  assert.ok(JSON.parse(out.split("VUL:").at(-1)).error);
  assert.equal(JSON.parse(readFileSync(file)).apiKey, "switched");
});
test("skin modules compile offline with no filesystem, network or bare imports", () => {
  const bundle = (code) =>
    JSON.parse(
      execFileSync(join(runtime, "node"), [join(runtime, "skin-modules.mjs")], {
        input: JSON.stringify({
          entries: ["src/main.js"],
          files: {
            "src/main.js": code,
            "helper.js": "export const label='offline-demo'",
            "src/util.mjs": "export {label} from '../helper.js'",
          },
        }),
        encoding: "utf8",
        timeout: 8000,
        env: { PATH: "/nonexistent" },
      })
        .split("\nVUL:")
        .at(-1),
    );
  const ok = bundle(
    "import {label} from './util.mjs';document.title=label;import('../helper.js').then(m=>console.log(m.label))",
  );
  assert.match(ok.result, /offline-demo/);
  assert.match(ok.result, /runtime.load/);
  assert.ok(bundle("const file='util';import('./'+file+'.mjs')").result);
  for (const code of [
    "import 'node:fs'",
    "import '/etc/hosts'",
    "import 'https://example.com/x.js'",
    "import '../../helper.js'",
    "import './missing.js'",
    "import(window.name)",
    "import('../../'+name+'.js')",
    "import('https://example.com/'+name+'.js')",
  ])
    assert.ok(bundle(code).error, code);
});
test("Codex only reads the reset credit count, including when details are omitted", (t) => {
  const { home } = sandbox(t);
  writeFileSync(
    join(home, "codex"),
    `#!${join(runtime, "node")}
 const lines=require('node:readline').createInterface({input:process.stdin});
 lines.on("line",line=>{
 const {id,method,params}=JSON.parse(line);
 if(method==="initialize")console.log(JSON.stringify({id,result:{}}));
 else if(method==="account/rateLimits/read" && params.excludeResetCreditDetails===true){
 console.log(JSON.stringify({id,result:{rateLimitsByLimitId:{codex:{planType:"plus",primary:{usedPercent:6,windowDurationMins:300}}},rateLimitResetCredits:{availableCount:JSON.parse(process.env.COUNT),credits:[{secret:"private"}]}}}));
 }else if(method!=="initialized")process.exit(1);
 });`,
    { mode: 0o700 },
  );
  for (const count of [3, 0, -1, null, 1.5, "4"]) {
    const output = execFileSync(
      join(runtime, "node"),
      [join(runtime, "bridge.mjs"), "codex"],
      {
        input: "null",
        encoding: "utf8",
        timeout: 6000,
        env: {
          HOME: home,
          PATH: home,
          COUNT: JSON.stringify(count),
          HTTPS_PROXY: "http://localhost:3128",
        },
      },
    );
    const q = JSON.parse(output.split("VUL:").at(-1)).result;
    assert.equal(q.meters[0].utilization, 6);
    assert.equal(q.resetCreditsCount, count === 3 ? 3 : undefined);
    assert.ok(!output.includes("private"));
  }
});
