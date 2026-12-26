import { test, expect, publish, row } from "./fixtures";
import type { Page } from "@playwright/test";
async function create(page: Page, name: string) {
  await page.getByRole("button", { name: "Folders", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("New folder name").fill(name);
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog.getByText(name, { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
}
test("nested navigation, root, history, default destination and global search", async ({
  owner,
}) => {
  await create(owner, "Research");
  await owner.getByRole("button", { name: /Research/ }).click();
  await expect(
    owner
      .getByRole("navigation", { name: "Breadcrumb" })
      .locator('[aria-current="page"]'),
  ).toHaveText("Research");
  await create(owner, "Models");
  await owner.getByRole("button", { name: /Models/ }).click();
  const item = await publish(owner);
  await expect(
    item.getByLabel("Folder for Field notes").locator("option:checked"),
  ).toHaveText("/Research/Models");
  await owner.reload();
  await expect(item).toBeVisible();
  await owner.goBack();
  await expect(item).toHaveCount(0);
  await owner.goForward();
  await expect(item).toBeVisible();
  await owner.getByRole("button", { name: "Library" }).click();
  await expect(item).toHaveCount(0);
  await owner.getByLabel("Search catalog").fill("draft");
  await expect(item).toBeVisible();
  await item
    .getByLabel("Folder for Field notes")
    .selectOption({ label: "Root" });
  await expect(item.getByLabel("Folder for Field notes")).toHaveValue("");
  await owner.getByLabel("Search catalog").clear();
  await expect(item).toBeVisible();
});
test("move and rename a folder, delete it and preserve files at root", async ({
  owner,
}) => {
  await create(owner, "Guides");
  await create(owner, "Reports");
  const item = await publish(owner);
  await item
    .getByLabel("Folder for Field notes")
    .selectOption({ label: "/Guides" });
  await expect(item).toHaveCount(0);
  const manage = owner.getByRole("button", { name: "Folders", exact: true });
  await manage.click();
  const dialog = owner.getByRole("dialog");
  await dialog
    .getByLabel("Move folder Guides")
    .selectOption({ label: "/Reports" });
  await expect(dialog.getByText("Guides")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await owner.getByRole("button", { name: /Reports/ }).click();
  await manage.click();
  owner.once("dialog", (d) => d.accept("Archive"));
  await dialog.getByRole("button", { name: "Rename" }).click();
  await dialog.getByRole("button", { name: "Delete folder Archive" }).click();
  await owner
    .getByRole("button", { name: "Delete folder", exact: true })
    .click();
  await expect(dialog.getByText("Archive")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await owner.getByRole("button", { name: "Library" }).click();
  await expect(row(owner)).toBeVisible();
});
test("bulk move and confirmed bulk deletion", async ({ owner }) => {
  await create(owner, "Reports");
  await publish(owner);
  await publish(owner, { title: "Second", slug: "second" });
  await owner.getByLabel("Select all").check();
  await owner.getByLabel("Move selected").selectOption({ label: "/Reports" });
  await expect(owner.getByText("No artifacts found")).toBeVisible();
  await owner.getByRole("button", { name: /Reports/ }).click();
  await expect(row(owner, "Second")).toBeVisible();
  await owner.getByLabel("Select all").check();
  await owner.getByText("Delete selected").click();
  await owner.getByText("Delete permanently").click();
  await expect(owner.getByText("No artifacts found")).toBeVisible();
});
