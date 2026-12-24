import { build } from "vite";

export default async function buildClient() {
  await build({ configFile: "config/vite.config.ts" });
}
