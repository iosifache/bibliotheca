import { test, expect, publish, row } from "./fixtures";

test("renaming updates title and slug while keeping the file searchable", async ({
  owner,
}) => {
  const item = await publish(owner);
  await item.getByRole("button", { name: /Edit details/ }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Research notes");
  await dialog.getByLabel("Slug").fill("research-notes");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(row(owner, "Research notes")).toContainText("research-notes");
  await owner.reload();
  await owner.getByLabel("Search catalog").fill("First draft");
  await expect(row(owner, "Research notes")).toBeVisible();
  await expect(item).toHaveCount(0);
});

test("replacement updates search results without clearing the active query", async ({
  owner,
}) => {
  const item = await publish(owner);
  const search = owner.getByLabel("Search catalog");
  await search.fill("First draft");
  await expect(owner.getByText("1 result", { exact: true })).toBeVisible();
  await item.getByRole("button", { name: /Replace/ }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByLabel("New file").setInputFiles({
    name: "replacement.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Replacement quasar"),
  });
  await dialog.getByRole("button", { name: "Replace file" }).click();
  await expect(item).toHaveCount(0);
  await expect(search).toHaveValue("First draft");
  await search.fill("quasar");
  await expect(item).toBeVisible();
  await search.clear();
  await expect(item).toBeVisible();
});
test("sorts titles both ways and exposes the active sort column", async ({
  owner,
}) => {
  await publish(owner);
  await publish(owner, { title: "Alpha", slug: "alpha" });
  const title = owner.getByRole("columnheader", { name: "Title" });
  const first = owner.locator("tbody tr").first();
  await title.getByRole("button").click();
  await expect(first).toContainText("Alpha");
  await title.getByRole("button").click();
  await expect(first).toContainText("Field notes");
  for (const name of ["Size", "Visibility", "Folder", "Updated"]) {
    const header = owner.getByRole("columnheader", { name });
    await header.getByRole("button").click();
    await expect(header).toHaveAttribute(
      "aria-sort",
      name === "Updated" ? "descending" : "ascending",
    );
  }
});
test("deletion requires confirmation and persists on refresh", async ({
  owner,
}) => {
  const item = await publish(owner);
  await item.getByRole("button", { name: /Delete/ }).click();
  await owner.getByRole("button", { name: "Cancel" }).click();
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: /Delete/ }).click();
  await owner.getByRole("button", { name: "Delete artifact" }).click();
  await expect(owner.getByText("No artifacts found")).toBeVisible();
  await owner.reload();
  await expect(owner.getByText("No artifacts found")).toBeVisible();
});
