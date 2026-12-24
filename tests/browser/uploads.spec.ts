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
