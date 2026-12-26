import { it, expect } from "vitest";
import { fileDefaults } from "../../src/client/lib/uploads";
it("suggests editable titles and URL slugs without discarding dots in the title", () => {
  const file = new File(["test"], "Quarterly Report v2.1!.MD");
  expect(fileDefaults(file)).toEqual({
    file,
    title: "Quarterly Report v2.1!",
    slug: "quarterly-report-v2-1",
  });
});
it("caps title and slug lengths and removes trailing slug separators", () => {
  const { title, slug } = fileDefaults(
    new File([], "A".repeat(99) + "--" + "b".repeat(150) + ".html"),
  );
  expect(title).toHaveLength(200);
  expect(slug).toBe("a".repeat(99));
});
