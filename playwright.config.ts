import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://admin.localhost:3217",
    browserName: "chromium",
    channel: "chrome",
    headless: true,
    trace: "retain-on-failure",
  },
  webServer: {
    command:
      "rm -rf .playwright-data && npm run build && HOST=127.0.0.1 PORT=3217 ADMIN_ORIGIN=http://admin.localhost:3217 CONTENT_ORIGIN=http://content.localhost:3217 ADMIN_PASSWORD=browser-fixture-pass MCP_BEARER_TOKEN=fixture-bearer-value SHARE_TOKEN_ENCRYPTION_KEY=fixture-encryption-value DATA_DIR=$PWD/.playwright-data COOKIE_SECURE=false NODE_ENV=test npm start",
    url: "http://admin.localhost:3217/healthz",
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
