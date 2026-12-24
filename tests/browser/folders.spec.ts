import { test, expect, publish } from "./fixtures";
test("create, file, move, filter, rename and remove a folder without losing its contents", async ({
  owner,
}) => {
  const folders = owner.getByRole("button", { name: "Folders" });
  const dialog = owner.getByRole("dialog");
  await folders.click();
  await dialog.getByPlaceholder("New folder name").fill("Research");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog.getByText("Research")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  const item = await publish(owner, { folder: "Research" });
  const assignment = item.getByLabel("Folder for Field notes");
  await expect(assignment.locator("option:checked")).toHaveText("Research");
  await assignment.selectOption({ label: "Unfiled" });
  await expect(assignment).toHaveValue("");
  await assignment.selectOption({ label: "Research" });
  await expect(assignment.locator("option:checked")).toHaveText("Research");
  const filter = owner.getByRole("combobox", { name: "Folder", exact: true });
  await filter.selectOption("unfiled");
  await expect(item).toHaveCount(0);
  await filter.selectOption({ label: "Research" });
  await expect(item).toBeVisible();
  await folders.click();
  owner.once("dialog", (d) => d.accept("Archive"));
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(dialog.getByText("Archive")).toBeVisible();
  await dialog.getByRole("button", { name: "Delete folder Archive" }).click();
  await owner
    .getByRole("button", { name: "Delete folder", exact: true })
    .click();
  await expect(dialog.getByText("Archive")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await filter.selectOption("unfiled");
  await expect(assignment).toHaveValue("");
});
