import { notices } from "./notices.mjs";
import assert from "node:assert/strict";
import metadata from "../package.json" with { type: "json" };
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { writeFileSync, readdirSync, statSync } from "node:fs";
import process from "node:process";
const main = "dist/bibliotheca.cjs";
const output =
  "dist/bibliotheca" + (process.platform === "win32" ? ".exe" : "");
await build({
  entryPoints: ["src/server/index.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node26",
  outfile: main,
});
const assets = {};
for (const name of readdirSync("dist/client", { recursive: true })) {
  const file = "dist/client/" + name;
  if (statSync(file).isFile()) assets[name.replaceAll("\\", "/")] = file;
}
writeFileSync(
  "dist/sea.json",
  JSON.stringify({ main, output, assets, disableExperimentalSEAWarning: true }),
);
execFileSync(process.execPath, ["--build-sea", "dist/sea.json"], {
  stdio: "inherit",
});
if (process.platform === "darwin")
  execFileSync("codesign", ["--sign", "-", "--force", output]);
assert.equal(
  execFileSync(output, ["version"], { encoding: "utf8" }).trim(),
  metadata.version,
);
writeFileSync("dist/THIRD-PARTY-NOTICES.txt", notices());
