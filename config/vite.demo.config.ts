import { defineConfig, mergeConfig } from "vite";
import config from "./vite.config.ts";
export default mergeConfig(
  config,
  defineConfig({
    root: "demo",
    base: "./",
    publicDir: false,
    build: { outDir: "../dist/demo", emptyOutDir: true },
  }),
);
