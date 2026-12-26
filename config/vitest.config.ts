import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    exclude: ["tests/browser/**", "test-results/**", "playwright-report/**"],
    fileParallelism: true,
    coverage: {
      provider: "v8",
      include: ["src/server/**/*.ts"],
      reportsDirectory: "dist/coverage",
      reporter: ["text", "html", "json-summary"],
    },
  },
});
