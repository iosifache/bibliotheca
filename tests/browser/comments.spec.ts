import { type Page } from "@playwright/test";
import { test, expect, publish, share } from "./fixtures";

async function post(guest: Page, url: string) {
  await guest.goto(url);
  await guest.getByRole("button", { name: /Comments/ }).click();
  await expect(guest.locator("#commentsPanel")).toHaveAttribute(
    "aria-hidden",
    "false",
  );
  await guest.getByPlaceholder("Display name (unverified)").fill("Guest");
  await guest
    .getByPlaceholder("Add a plain-text comment")
    .fill("Please update this");
  await guest.getByRole("button", { name: "Post comment" }).click();
  await expect(guest.getByText("Please update this")).toBeVisible();
}
test("guest feedback and owner replies survive replacement at the original link", async ({
  owner,
  guest,
}) => {
  const item = await publish(owner);
  const url = await share(owner, true);
  await post(guest, url);
  await owner.getByRole("button", { name: "Refresh" }).click();
  await expect(item.getByTitle("Unread comments")).toHaveText("1");
  await item.getByRole("button", { name: /Comments for/ }).click();
  const dialog = owner.getByRole("dialog");
  await expect(dialog.getByText("Please update this")).toBeVisible();
  await dialog.getByLabel("Owner comment").fill("Updated the report");
  await dialog.getByRole("button", { name: "Post as owner" }).click();
  await expect(dialog.getByText("Updated the report")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(item.getByTitle("Unread comments")).toHaveCount(0);
  await item.getByRole("button", { name: /Replace/ }).click();
  await dialog.getByLabel("New file").setInputFiles({
    name: "revision.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Revised report"),
  });
  await dialog.getByRole("button", { name: "Replace file" }).click();
  await expect(dialog).toHaveCount(0);
  await item.getByRole("button", { name: /Share Field/ }).click();
  await expect(dialog.locator("input[readonly]")).toHaveValue(url);
  await guest.reload();
  await expect(
    guest
      .frameLocator("#preview")
      .getByRole("heading", { name: "Revised report" }),
  ).toBeVisible();
  await guest.getByRole("button", { name: /Comments/ }).click();
  await expect(guest.getByText("Please update this")).toBeVisible();
  await expect(guest.getByText("Updated the report")).toBeVisible();
});
test("owner moderation removes a guest comment from both views", async ({
  owner,
  guest,
}) => {
  const item = await publish(owner);
  await post(guest, await share(owner, true));
  await item.getByRole("button", { name: /Comments for/ }).click();
  await owner.getByRole("button", { name: "Delete comment" }).click();
  await owner.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(owner.getByText("No comments yet.")).toBeVisible();
  await guest.reload();
  await guest.getByRole("button", { name: /Comments/ }).click();
  await expect(guest.getByText("Please update this")).toHaveCount(0);
});
test("disabling comments blocks writes from a previously authorized guest", async ({
  owner,
  guest,
}) => {
  const item = await publish(owner);
  await guest.goto(await share(owner, true));
  await guest.getByRole("button", { name: /Comments/ }).click();
  await expect(
    guest.getByRole("button", { name: "Post comment" }),
  ).toBeVisible();
  await item.getByRole("button", { name: /Share Field/ }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByLabel(/Allow unverified/).uncheck();
  await dialog.getByRole("button", { name: "Save settings" }).click();
  await expect(item.getByText("Guest comments")).toHaveCount(0);
  const result = await guest.evaluate(async () => {
    const write = await fetch(location.pathname + "/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ displayName: "Guest", body: "Denied" }),
    });
    return [write.status, (await write.json()).error.code];
  });
  expect(result).toEqual([403, "comments_disabled"]);
  await guest.reload();
  await expect(
    guest.frameLocator("#preview").getByText("First draft"),
  ).toBeVisible();
  await expect(guest.getByRole("button", { name: "Post comment" })).toHaveCount(
    0,
  );
});
