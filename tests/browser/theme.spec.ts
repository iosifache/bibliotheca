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
