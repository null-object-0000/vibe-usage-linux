import { cpSync, mkdirSync, copyFileSync, chmodSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const dir = "src-tauri/runtime";
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
copyFileSync("node_modules/node-linux-x64/bin/node", dir + "/node");
chmodSync(dir + "/node", 0o755);
copyFileSync("node_modules/node-linux-x64/LICENSE", dir + "/NODE-LICENSE");
cpSync("node_modules/@vibe-cafe/vibe-usage", dir + "/cli", { recursive: true });
cpSync("desktop", dir, { recursive: true });
execFileSync(dir + "/node", [
  dir + "/cli/bin/vibe-usage.js",
  "quota",
  "discover",
  "--json",
]);
