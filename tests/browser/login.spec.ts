import { test, expect, login, password } from "./fixtures";

test("wrong password keeps the library closed and allows a retry", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Admin password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Invalid credentials");
  await expect(page.getByRole("button", { name: "Publish" })).toHaveCount(0);
  await page.getByLabel("Admin password").fill(password);
  await page.getByLabel("Admin password").press("Enter");
  await expect(page.getByText("No artifacts found")).toBeVisible();
});
test("session survives refresh until explicit sign out", async ({ owner }) => {
  await owner.reload();
  await expect(owner.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await owner.getByRole("button", { name: "Settings" }).click();
  await owner.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(owner.getByLabel("Admin password")).toBeVisible();
  await owner.reload();
  await expect(owner.getByLabel("Admin password")).toHaveValue("");
});

test("changing the password invalidates both owner sessions and the old password", async ({
  owner,
  browser,
  baseURL,
}) => {
  const second = await browser.newPage({ baseURL });
  try {
    await login(second);
    await owner.getByRole("button", { name: "Settings" }).click();
    const dialog = owner.getByRole("dialog");
    await expect(dialog.getByLabel("Current password")).toBeVisible();
    await expect(dialog.getByLabel("New password")).toBeVisible();
    await dialog.getByLabel("Current password").fill(password);
    const next = "new-owner-fixture-value";
    await dialog.getByLabel("New password").fill(next);
    await dialog
      .getByRole("button", { name: "Save and sign out everywhere" })
      .click();
    await expect(owner.getByLabel("Admin password")).toBeVisible();
    await second.reload();
    await second.getByLabel("Admin password").fill(password);
    await second.getByRole("button", { name: "Sign in" }).click();
    await expect(second.getByRole("alert")).toHaveText("Invalid credentials");
    await login(owner, next);
  } finally {
    await second.close();
  }
});
