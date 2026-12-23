import { expect, test } from "@playwright/test";

test("the signed-out catalog provides standalone and Apple Home Screen icons", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.getByLabel("Admin password")).toBeVisible();
  await expect(page.getByLabel("Admin password")).toHaveValue("");
  await page
    .locator('img[src="/bibliotheca.svg"]')
    .evaluate((image: HTMLImageElement) => image.decode());

  const link = (rel: string) =>
    page
      .locator(`link[rel="${rel}"]`)
      .evaluate((element: HTMLLinkElement) => element.href);
  const manifest = await (await request.get(await link("manifest"))).json();
  expect(manifest).toMatchObject({
    name: "Bibliotheca",
    display: "standalone",
    start_url: "/",
  });
  const touchIcon = await link("apple-touch-icon");
  const sizes = await page.evaluate(
    async (urls: string[]) => {
      return Promise.all(
        urls.map(async (src) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          return [image.naturalWidth, image.naturalHeight];
        }),
      );
    },
    [touchIcon, ...manifest.icons.map((icon: { src: string }) => icon.src)],
  );
  expect(sizes[0]).toEqual([180, 180]);
  expect(sizes.slice(1)).toEqual(
    expect.arrayContaining([
      [192, 192],
      [512, 512],
    ]),
  );
});
