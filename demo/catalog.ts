import touchControls from "./touch.js?raw";
import { draft, question, reply } from "./review";
import llm from "../examples/llm.html?raw";
import tls from "../examples/tls.html?raw";
import flight from "../examples/flight-16.md?raw";
import { renderMarkdown } from "../src/server/markdown";

export const catalog = [
  {
    slug: "llm",
    folder: "Guides",
    title: "Inside a language model",
    format: "HTML",
    versions: [llm],
    comments: ["Try selecting “cat” to see the causal mask."],
  },
  {
    slug: "tls",
    folder: "Guides",
    title: "How TLS 1.3 works",
    format: "HTML",
    versions: [tls],
    comments: [
      "Which messages can an observer read?",
      "The first two rows are sent in cleartext in this example.",
    ],
  },
  {
    slug: "flight-16",
    folder: "Reports",
    title: "Two catches, one flight",
    format: "Markdown",
    versions: [draft(flight), flight],
    comments: [question, reply],
  },
];
export function preview(source: string, format: string) {
  const doc = format === "Markdown" ? renderMarkdown(source) : source;
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src ${format === "HTML" ? "'unsafe-inline'" : "'none'"}; base-uri 'none'; form-action 'none'">`;
  const controls = format === "HTML" ? `<script>${touchControls}</script>` : "";
  return doc.replace(
    /<head>|<html lang="en">/,
    (match) => match + policy + controls,
  );
}
