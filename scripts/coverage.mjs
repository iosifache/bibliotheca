// Render only numeric totals. The HTML report (including source) stays in dist.
import { appendFile, readFile, writeFile } from "node:fs/promises";

const { total } = JSON.parse(
  await readFile("dist/coverage/coverage-summary.json", "utf8"),
);
const rows = ["lines", "statements", "branches", "functions"].map((key) => {
  const { pct, covered, total: count } = total[key];
  if (!Number.isFinite(pct) || !count)
    throw Error("Missing coverage for " + key);
  return `| ${key} | ${pct}% | ${covered} / ${count} |`;
});
const lines = total.lines.pct;
const label = `Server line coverage: ${lines}%`;
const color = lines >= 90 ? "#147d42" : lines >= 80 ? "#427419" : "#995800";
const badge = `<svg xmlns="http://www.w3.org/2000/svg" width="157" height="20" role="img" aria-label="${label}">
  <title>${label}</title>
  <rect width="157" height="20" rx="3" fill="#354354"/>
  <path fill="${color}" d="M101 0h53q3 0 3 3v14q0 3-3 3h-53z"/>
  <g font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" fill="white" text-anchor="middle">
    <text x="50" y="14">server coverage</text>
    <text x="129" y="14">${lines}%</text>
  </g>
</svg>
`;
await writeFile("demo/assets/coverage.svg", badge);
if (process.env.GITHUB_STEP_SUMMARY) {
  await appendFile(
    process.env.GITHUB_STEP_SUMMARY,
    [
      "## Server coverage",
      "Vitest unit and integration tests. Download the server-coverage artifact for the HTML report.",
      "",
      "| Metric | Coverage | Covered / total |",
      "| --- | ---: | ---: |",
      ...rows,
      "",
    ].join("\n"),
  );
}
