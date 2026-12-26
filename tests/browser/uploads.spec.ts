import { test, expect, publish, upload, row } from "./fixtures";

test("published Markdown stays private after reload and renders without running HTML", async ({
  owner,
}) => {
  await publish(owner, {
    buffer: Buffer.from("# First draft\n\n<button>Untrusted</button>"),
  });
  await owner.reload();
  await expect(row(owner).getByText("Private")).toBeVisible();
  await row(owner)
    .getByRole("button", { name: /Preview/ })
    .click();
  const frame = owner
    .frameLocator('iframe[title="Preview Field notes"]')
    .frameLocator('iframe[title="Artifact preview"]');
  await expect(
    frame.getByRole("heading", { name: "First draft" }),
  ).toBeVisible();
  await expect(frame.getByText("<button>Untrusted</button>")).toBeVisible();
  await expect(frame.locator("button")).toHaveCount(0);
});
test("duplicate slug leaves the original intact", async ({ owner }) => {
  await publish(owner);
  await upload(owner, { title: "Duplicate" });
  await expect(owner.getByRole("dialog")).toContainText("already exists");
  await owner.getByRole("button", { name: "Cancel" }).click();
  await expect(row(owner)).toBeVisible();
  await expect(row(owner, "Duplicate")).toHaveCount(0);
});
test("rejects a disguised image and lets the owner fix the file", async ({
  owner,
}) => {
  await upload(owner, { name: "notes.png", mimeType: "image/png" });
  const dialog = owner.getByRole("dialog");
  await expect(dialog).toContainText("matching extension");
  await dialog
    .getByLabel("File", { exact: true })
    .setInputFiles("demo/examples/flight-16.md");
  await dialog.getByRole("button", { name: "Publish privately" }).click();
  await expect(row(owner)).toBeVisible();
});

test("an upload above the configured limit never appears in the catalog", async ({
  owner,
}) => {
  const response = owner.waitForResponse(
    (r) =>
      r.url().endsWith("/api/artifacts") && r.request().method() === "POST",
  );
  await upload(owner, { buffer: Buffer.alloc(1024 * 1024 + 1, 65) });
  expect((await response).status()).toBe(413);
  await expect(owner.getByRole("dialog")).toContainText(/file too large/i);
  await owner.getByRole("button", { name: "Cancel" }).click();
  await expect(owner.getByText("No artifacts found")).toBeVisible();
});
test("drop multiple files and retry only failed slugs", async ({ owner }) => {
  await owner.locator("main").evaluate((el) => {
    const dataTransfer = new DataTransfer();
    for (const title of ["First", "Second"])
      dataTransfer.items.add(
        new File(["# " + title], "same.md", { type: "text/markdown" }),
      );
    el.dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer }));
  });
  const dialog = owner.getByRole("dialog");
  await expect(dialog.getByLabel("Title")).toHaveCount(2);
  await dialog.getByText("Publish privately").click();
  await expect(dialog).toContainText("already exists");
  await expect(dialog.getByLabel("Title")).toHaveCount(1);
  await dialog.getByLabel("Title").fill("Retry");
  await dialog.getByLabel("Slug").fill("retry");
  await dialog.getByText("Publish privately").click();
  await expect(row(owner, "Retry")).toBeVisible();
  await expect(row(owner, "same")).toBeVisible();
  await expect(owner.getByRole("progressbar")).toHaveAttribute("value", "15");
});
test("multiple file chooser publishes both files in dark mode on a phone", async ({
  owner,
}) => {
  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.emulateMedia({ colorScheme: "dark" });
  await owner.getByText("Publish", { exact: true }).click();
  await owner.getByLabel("File", { exact: true }).setInputFiles(
    ["alpha", "beta"].map((name) => ({
      name: name + ".md",
      mimeType: "text/markdown",
      buffer: Buffer.from("# " + name),
    })),
  );
  await owner.getByText("Publish privately").click();
  for (const title of ["alpha", "beta"])
    await expect(row(owner, title)).toBeVisible();
  expect(
    await owner.evaluate(
      () => getComputedStyle(document.documentElement).colorScheme,
    ),
  ).toBe("dark");
  expect(
    await owner.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const button = row(owner, "alpha").getByRole("button", {
    name: /Version history/,
  });
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeInViewport();
  await button.click();
  await expect(owner.getByText("v1 · Current")).toBeVisible();
});
