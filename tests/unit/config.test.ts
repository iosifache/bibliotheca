import { afterEach, expect, it, vi } from "vitest";
import { loadConfig, placeholder } from "../../src/server/config.js";
afterEach(() => {
  vi.unstubAllEnvs();
});
it("recognizes placeholders after trimming and case folding", () => {
  for (const value of [
    " CHANGE_ME ",
    "ChangeMe",
    "REPLACE-WITH-A-SECRET",
    "password",
  ])
    expect(placeholder(value)).toBe(true);
  expect(placeholder("a-unique-long-passphrase")).toBe(false);
});
it.each([
  "https://user@example.test",
  "https://files.example.test/path",
  "ftp://files.example.test",
  "https://files.example.test?q=1",
])("rejects a non-origin URL %s", (value) => {
  vi.stubEnv("ADMIN_ORIGIN", value);
  expect(() => loadConfig({ encryptionKey: Buffer.alloc(32) })).toThrow(
    /origin without/,
  );
});
it("requires distinct hostnames when ports differ and identical schemes", () => {
  const adminOrigin = new URL("https://admin.example.test");
  const config = { adminOrigin, encryptionKey: Buffer.alloc(32) };
  expect(() =>
    loadConfig({
      ...config,
      contentOrigin: new URL("https://admin.example.test:8080"),
    }),
  ).toThrow(/separate hostnames/);
  expect(() =>
    loadConfig({
      ...config,
      contentOrigin: new URL("http://files.example.test"),
    }),
  ).toThrow(/same scheme/);
});
