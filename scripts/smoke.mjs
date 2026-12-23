import { spawn, execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync, cpSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { once } from "node:events";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";

const exe = resolve(
  "dist/bibliotheca" + (process.platform === "win32" ? ".exe" : ""),
);
const cwd = mkdtempSync(join(tmpdir(), "bibliotheca-"));
// Parallel test runs must never send their bootstrap tokens to each other's servers.
const probe = createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const port = String(probe.address().port);
const url = "http://127.0.0.1:" + port;
const closed = once(probe, "close");
probe.close();
await closed;
const token = randomBytes(32).toString("hex");
const env = {
  ...process.env,
  ADMIN_ORIGIN: url,
  CONTENT_ORIGIN: url,
  DATA_DIR: join(cwd, "data"),
  BIBLIOTHECA_URL: url,
  BIBLIOTHECA_TOKEN: token,
};
delete env.SHARE_TOKEN_ENCRYPTION_KEY;
const cli = (...args) =>
  execFileSync(exe, args, { cwd, env, timeout: 20000, encoding: "utf8" });
async function start(bootstrap) {
  const child = spawn(exe, ["serve", "--host", "127.0.0.1", "--port", port], {
    cwd,
    env: {
      ...env,
      ADMIN_PASSWORD: bootstrap ? randomBytes(24).toString("hex") : "",
      MCP_BEARER_TOKEN: bootstrap ? token : "",
    },
    stdio: "inherit",
  });
  try {
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw Error("Startup failed");
      if ((await fetch(url + "/healthz").catch(() => null))?.ok) return child;
      await delay(100);
    }
    throw Error("Startup timed out");
  } catch (error) {
    child.kill();
    throw error;
  }
}
async function stop(child) {
  const exit = once(child, "exit");
  child.kill();
  await exit;
}
let server;
try {
  server = await start(true);
  assert.match(await (await fetch(url)).text(), /id="root"/);
  assert.match(await (await fetch(url + "/bibliotheca.svg")).text(), /<svg/);
  writeFileSync(join(cwd, "note.md"), "# Original");
  const { artifactId } = JSON.parse(cli("publish", "note.md"));
  assert.ok(artifactId);
  writeFileSync(join(cwd, "note.md"), "# Revised");
  cli("replace", artifactId, "note.md");
  await stop(server);
  server = null;
  cpSync(env.DATA_DIR, join(cwd, "restore"), { recursive: true });
  env.DATA_DIR = join(cwd, "restore");
  server = await start(false);
  assert.equal(JSON.parse(cli("list")).artifacts[0].id, artifactId);
  assert.equal(cli("get", artifactId), "# Revised");
  assert.equal(cli("get", artifactId, "--revision", "1"), "# Original");
  console.log("Standalone publish, replacement and restore passed");
} finally {
  if (server && server.exitCode === null) await stop(server);
  rmSync(cwd, { recursive: true, force: true });
}
