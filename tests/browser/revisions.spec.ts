import { test, expect, publish, share, fillUpload, row } from "./fixtures";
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

test("linked files require a clean commit and show the original source after restore", async ({
  owner,
}) => {
  const repository = "https://gitlab.com/team/project";
  const first = "a".repeat(40),
    second = "b".repeat(40);
  await fillUpload(owner);
  const dialog = owner.getByRole("dialog");
  await dialog.getByText("Git source (optional)").click();
  await dialog.getByLabel("Source repository").fill(repository);
  await dialog.getByLabel("Git commit").fill(first);
  await dialog.getByRole("button", { name: "Publish privately" }).click();
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Publish privately" }).click();
  await expect(dialog).toHaveCount(0);
  const item = row(owner);
  const indicator = item.getByRole("link", { name: /Git commit/ });
  await expect(indicator).toBeVisible();
  await expect(indicator).toHaveAttribute(
    "href",
    repository + "/-/commit/" + first,
  );
  await expect(indicator).toHaveAttribute(
    "title",
    `Git commit ${first.slice(0, 12)} · ${repository}`,
  );
  await item.getByRole("button", { name: /Replace/ }).click();
  await expect(dialog.getByLabel("Source repository")).toHaveValue(repository);
  await expect(dialog.getByLabel("Git commit")).toHaveValue("");
  await dialog.getByLabel("New file").setInputFiles({
    name: "second.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("second"),
  });
  await dialog.getByLabel("Git commit").fill(second);
  await dialog.getByRole("checkbox").check();
  await dialog.getByText("Replace file").click();
  await expect(dialog).toHaveCount(0);
  await expect(indicator).toHaveAttribute(
    "href",
    repository + "/-/commit/" + second,
  );
  const history = item.getByRole("button", { name: /Version history/ });
  await history.click();
  const commit = (sha: string) =>
    dialog.getByRole("link", { name: sha.slice(0, 12) });
  await expect(commit(first)).toHaveAttribute(
    "href",
    repository + "/-/commit/" + first,
  );
  await expect(commit(second)).toHaveAttribute(
    "href",
    repository + "/-/commit/" + second,
  );
  owner.once("dialog", (d) => d.accept());
  await dialog.getByText("Restore", { exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await history.click();
  await expect(commit(first)).toHaveCount(2);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(indicator).toHaveAttribute(
    "href",
    repository + "/-/commit/" + first,
  );
});

test("linking an existing file leaves earlier history unlinked and migrations require confirmation", async ({
  owner,
}) => {
  const item = await publish(owner);
  const dialog = owner.getByRole("dialog");
  const edit = item.getByRole("button", { name: /Edit details/ });
  const save = dialog.getByRole("button", { name: "Save changes" });
  const url = "https://github.com/team/project";
  await owner.setViewportSize({ width: 390, height: 844 });
  const indicator = item.getByRole("link", { name: /Git repository/ });
  await expect(indicator).toHaveCount(0);
  await edit.click();
  await expect(dialog).toHaveAccessibleName("Edit details");
  await expect(dialog.getByRole("group", { name: "General" })).toBeVisible();
  await expect(
    dialog.getByRole("group", { name: "Git provenance" }),
  ).toBeVisible();
  await dialog.getByLabel("Source repository").fill(url);
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(indicator).toBeVisible();
  await expect(indicator).toHaveAttribute("href", url);
  await expect(indicator).toBeInViewport();
  await item.getByRole("button", { name: /Replace/ }).click();
  await dialog.getByLabel("New file").setInputFiles({
    name: "new.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("v2"),
  });
  const commit = "c".repeat(40);
  await dialog.getByLabel("Git commit").fill(commit);
  await dialog.getByRole("checkbox").check();
  await dialog.getByText("Replace file").click();
  await expect(dialog).toHaveCount(0);
  await edit.click();
  await dialog
    .getByLabel("Source repository")
    .fill("https://code.example.com/new/team");
  owner.once("dialog", (d) => d.dismiss());
  await save.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await item.getByRole("button", { name: /Version history/ }).click();
  await expect(dialog.getByText("No recorded commit")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Restore" })).toBeDisabled();
  await expect(
    dialog.getByRole("link", { name: commit.slice(0, 12) }),
  ).toHaveAttribute("href", url + "/commit/" + commit);
});
