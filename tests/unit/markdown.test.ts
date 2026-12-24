import { it, expect } from "vitest";
import { renderMarkdown } from "../../src/server/markdown.js";
it("keeps formatting and link text while removing navigation and remote images", () => {
  const result = renderMarkdown(
    "# Report\n\n**Bold** [details](https://example.org) ![external](https://example.org/image.png)",
  );
  expect(result).toContain("<h1>Report</h1>");
  expect(result).toContain("<strong>Bold</strong>");
  expect(result).toContain("<span>details</span>");
  expect(result).not.toContain("example.org");
  expect(result).not.toContain("<img");
});
it("shows inline HTML as text while preserving embedded JPEG figures", () => {
  const result = renderMarkdown(
    "<button>Click</button>\n\n![local](data:image/jpeg;base64,/9j/2Q==)",
  );
  expect(result).toContain("&lt;button&gt;Click&lt;/button&gt;");
  expect(result).toContain('src="data:image/jpeg;base64,/9j/2Q=="');
});
