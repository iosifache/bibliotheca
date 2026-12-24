import { test, expect, publish, share } from "./fixtures";
test.use({ singleOrigin: true });

test("single-host HTML stays readable with scripts disabled for owners and guests", async ({
  owner,
  guest,
}) => {
  const item = await publish(owner, {
    name: "static.html",
    mimeType: "text/html",
    buffer: Buffer.from(
      '<!doctype html><h1>Static</h1><script>document.querySelector("h1").textContent="Interactive"</script>',
    ),
  });
  const url = await share(owner);
  await item.getByRole("button", { name: /Preview/ }).click();
  const preview = owner
    .frameLocator('iframe[title="Preview Field notes"]')
    .frameLocator("#preview");
  await expect(preview.getByRole("heading")).toHaveText("Static");
  await guest.goto(url);
  await expect(guest.frameLocator("#preview").getByRole("heading")).toHaveText(
    "Static",
  );
});
