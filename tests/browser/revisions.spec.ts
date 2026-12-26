import { test, expect, publish, share } from "./fixtures";
test("preview, download and restore a revision without losing the newer version or share", async ({
  owner,
  guest,
}) => {
  const item = await publish(owner);
  const url = await share(owner);
  await item.getByRole("button", { name: /Replace/ }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByLabel("New file").setInputFiles({
    name: "new.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# New draft"),
  });
  await dialog.getByText("Replace file").click();
  const history = item.getByRole("button", { name: /Version history/ });
  await history.click();
  await expect(dialog.getByText("v2 · Current")).toBeVisible();
  await dialog.getByText("Preview", { exact: true }).last().click();
  await expect(
    owner.frameLocator('iframe[title="Revision preview"]').getByRole("heading"),
  ).toHaveText("First draft");
  const download = owner.waitForEvent("download");
  await dialog.getByText("Download", { exact: true }).last().click();
  expect((await download).suggestedFilename()).toBe("notes.md");
  owner.once("dialog", (d) => d.accept());
  await dialog.getByText("Restore", { exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await history.click();
  await expect(dialog.getByText("v3 · Current")).toBeVisible();
  await expect(dialog.getByText("Restore", { exact: true })).toHaveCount(2);
  await guest.goto(url);
  await expect(guest.frameLocator("#preview").getByRole("heading")).toHaveText(
    "First draft",
  );
});
test("historical HTML previews keep scripting disabled", async ({ owner }) => {
  const item = await publish(owner, {
    name: "sample.html",
    mimeType: "text/html",
    buffer: Buffer.from(
      "<h1>Original</h1><script>document.querySelector('h1').textContent='Ran script'</script>",
    ),
  });
  await item.getByRole("button", { name: /Version history/ }).click();
  await owner.getByRole("dialog").getByText("Preview", { exact: true }).click();
  const preview = owner.locator('iframe[title="Revision preview"]');
  await expect(preview).toHaveAttribute("sandbox", "");
  await expect(preview.contentFrame().getByRole("heading")).toHaveText(
    "Original",
  );
});
