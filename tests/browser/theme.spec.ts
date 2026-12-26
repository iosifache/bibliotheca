import { test, expect, publish, share } from "./fixtures";

test("the guest viewer and Markdown follow system theme changes without reloading", async ({
  owner,
  guest,
}) => {
  await publish(owner);
  await guest.goto(await share(owner));
  const documentBody = guest.frameLocator("#preview").locator("body");
  await expect(documentBody).toContainText("First draft");
  for (const colorScheme of ["light", "dark", "light"] as const) {
    await guest.emulateMedia({ colorScheme });
    await expect(guest.locator("html")).toHaveCSS("color-scheme", colorScheme);
    await expect(documentBody).toHaveCSS(
      "background-color",
      colorScheme === "dark" ? "rgb(25, 26, 30)" : "rgb(255, 255, 255)",
    );
  }
});

test("owner can override system appearance, persist it and return to automatic switching", async ({
  owner,
}) => {
  const settings = owner.getByRole("button", { name: "Settings" });
  const html = owner.locator("html");
  await owner.emulateMedia({ colorScheme: "light" });
  await settings.click();
  const dialog = owner.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Appearance" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("heading", { name: "Access & account" }),
  ).toBeVisible();
  const choice = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  await expect(choice("System")).toHaveAttribute("aria-pressed", "true");
  await choice("Dark").click();
  await expect(html).toHaveCSS("color-scheme", "dark");
  await owner.reload();
  await expect(html).toHaveCSS("color-scheme", "dark");
  const item = await publish(owner);
  await item.getByRole("button", { name: /Preview/ }).click();
  const shell = owner.frameLocator('iframe[title="Preview Field notes"]');
  await expect(shell.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(shell.frameLocator("#preview").locator("body")).toHaveCSS(
    "background-color",
    "rgb(25, 26, 30)",
  );
  await owner.getByRole("button", { name: "Close", exact: true }).click();
  await settings.click();
  await expect(choice("Dark")).toHaveAttribute("aria-pressed", "true");
  await owner.emulateMedia({ colorScheme: "dark" });
  await choice("Light").click();
  await expect(html).toHaveCSS("color-scheme", "light");
  await choice("System").click();
  await expect(html).toHaveCSS("color-scheme", "dark");
  await owner.emulateMedia({ colorScheme: "light" });
  await expect(html).toHaveCSS("color-scheme", "light");
});
