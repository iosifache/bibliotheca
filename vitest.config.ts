import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["tests/browser/**", "test-results/**", "playwright-report/**"],
    fileParallelism: true,
  },
});
