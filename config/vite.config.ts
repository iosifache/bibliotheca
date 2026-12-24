import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

const client = path.resolve(import.meta.dirname, "../src/client");

export default defineConfig({
  root: client,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": client,
    },
  },
  build: {
    outDir: "../../dist/client",
    emptyOutDir: true,
  },
});
