import { expect, it } from "vitest";
import { cleanTitle, validateSlug } from "../../src/server/artifacts.js";

it("trims titles before enforcing the 200-character limit", () => {
  const title = "x".repeat(200);
  expect(cleanTitle("  " + title + "  ")).toBe(title);
  expect(cleanTitle("  Révision  2 ")).toBe("Révision  2");
  expect(() => cleanTitle(title + "x")).toThrow(/Title must/);
  expect(() => cleanTitle("  \n")).toThrow(/Title must/);
});
it("accepts numbers, single hyphens and the maximum slug length", () => {
  for (const slug of ["a", "release-2", "x".repeat(100)])
    expect(validateSlug(slug)).toBe(slug);
});
it.each([
  "",
  "a".repeat(101),
  "UPPER",
  "two words",
  "two--words",
  "-start",
  "end-",
  "a/b",
])("rejects invalid slug %j", (slug) => {
  expect(() => validateSlug(slug)).toThrow(/Slug must/);
});
