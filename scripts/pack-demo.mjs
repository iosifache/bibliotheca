// Produce one portable file for offline viewing and project-path hosting.
import { readFile, writeFile, rm } from "node:fs/promises";
const root = "dist/demo/";
const index = root + "index.html";
let html = await readFile(index, "utf8");
const script = html.match(
  /<script type="module"[^>]+src="(\.\/assets\/[^"]+)"><\/script>/,
);
const style = html.match(
  /<link rel="stylesheet"[^>]+href="(\.\/assets\/[^"]+)">/,
);
if (!script || !style) throw Error("Unexpected Vite output");
const js = await readFile(root + script[1], "utf8");
const css = await readFile(root + style[1], "utf8");
html = html
  .replace(
    script[0],
    () =>
      '<script type="module">' +
      js.replace(/<\/script/gi, "<\\/script") +
      "</script>",
  )
  .replace(style[0], () => "<style>" + css + "</style>");
await writeFile(index, html);
await rm(root + "assets", { recursive: true });
