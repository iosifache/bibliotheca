import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "../tests/browser",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 2,
  reporter: [["list"]],
  use: {
    browserName: "chromium",
    channel: "chrome",
    headless: true,
    trace: "retain-on-failure",
  },
  globalSetup: "../tests/browser/setup.ts",
});
