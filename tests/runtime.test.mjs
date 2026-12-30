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
  assert.equal(state.version, "0.15.27");
  assert.equal(run("tick"), false);
  assert.equal(run("auto", false), true);
  assert.equal(run("status").enabled, false);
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
  assert.equal(run("status").version, "0.15.27");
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
