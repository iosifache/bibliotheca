import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { cli } from "../../src/server/cli.js";
import { createApplication } from "../../src/server/app.js";
import { loadConfig } from "../../src/server/config.js";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("validates command arguments before requiring client credentials", async () => {
  vi.stubEnv("BIBLIOTHECA_TOKEN", undefined);
  await expect(cli(["replace", "id"])).rejects.toThrow(/replace ID FILE/);
  await expect(cli(["get", "id", "--unknown"])).rejects.toThrow(/unknown/i);
  await expect(cli(["list"])).rejects.toThrow(/BIBLIOTHECA_TOKEN/);
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  await cli(["-h"]);
  expect(output).toHaveBeenCalledWith(expect.stringContaining("publish FILE"));
  await cli(["version"]);
  expect(output).toHaveBeenLastCalledWith(
    expect.stringMatching(/^\d+\.\d+\.\d+/),
  );
});

it("applies standalone server options without requiring a token", async () => {
  vi.stubEnv("PORT", "9000");
  vi.stubEnv("DATA_DIR", "default");
  vi.stubEnv("HOST", undefined);
  expect(await cli([])).toBe("127.0.0.1");
  expect(
    await cli([
      "serve",
      "--port",
      "9999",
      "--data-dir",
      "library",
      "--host",
      "localhost",
    ]),
  ).toBe("localhost");
  expect(process.env.PORT).toBe("9999");
  expect(process.env.DATA_DIR).toBe("library");
});

async function startLibrary() {
  const dataDirectory = await mkdtemp(join(tmpdir(), "bibliotheca-cli-"));
  onTestFinished(() => rm(dataDirectory, { recursive: true, force: true }));
  const server = createServer().listen(0, "127.0.0.1");
  onTestFinished(() => {
    if (server.listening) server.close();
  });
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("No port");
  const origin = new URL("http://127.0.0.1:" + address.port);
  const config = loadConfig({
    port: address.port,
    dataDirectory,
    adminOrigin: origin,
    contentOrigin: origin,
    adminPassword: "cli-fixture-owner",
    mcpBearerToken: "cli-fixture-token",
  });
  const app = await createApplication(config);
  app.setServer(server);
  server.on("request", app.app);
  onTestFinished(() => app.close());
  vi.stubEnv("BIBLIOTHECA_URL", origin.origin);
  vi.stubEnv("BIBLIOTHECA_TOKEN", config.mcpBearerToken);
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  async function run(...args: string[]) {
    output.mockClear();
    await cli(args);
    return JSON.parse(output.mock.lastCall![0]);
  }
  return { run, dataDirectory };
}

it("publishes long filenames with a valid default slug and preserves existing output files", async () => {
  const { run, dataDirectory } = await startLibrary();
  const stem = "A".repeat(99) + " Notes";
  const file = join(dataDirectory, stem + ".md");
  await writeFile(file, "# Original");
  const { artifactId: id } = await run("publish", file);
  expect((await run("list", "--search", "Notes")).artifacts).toMatchObject([
    { id, title: stem, slug: "a".repeat(99) },
  ]);
  await writeFile(file, "# Revised");
  await run("replace", id, file);
  await expect(
    cli(["get", id, "--revision", "1", "--output", file]),
  ).rejects.toMatchObject({ code: "EEXIST" });
  expect(await readFile(file, "utf8")).toBe("# Revised");
  const previous = join(dataDirectory, "previous.md");
  await cli(["get", id, "--revision", "1", "--output", previous]);
  expect(await readFile(previous, "utf8")).toBe("# Original");
});

it("reports invalid credentials and missing folders without changing the library", async () => {
  const { run } = await startLibrary();
  await run("mkdir", "/Notes");
  await expect(run("move-folder", "/Notes", "/Missing")).rejects.toThrow(
    /folder/i,
  );
  expect((await run("ls")).folders).toMatchObject([{ path: "/Notes" }]);
  vi.stubEnv("BIBLIOTHECA_TOKEN", "invalid-fixture");
  await expect(run("list")).rejects.toThrow(/invalid_token/);
});
