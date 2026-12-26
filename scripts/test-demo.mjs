import { chromium, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const browser = await chromium.launch({ channel: "chrome" });
const url = pathToFileURL(resolve("dist/demo/index.html")).href;
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      offline: true,
      colorScheme: width === 390 ? "dark" : "light",
      hasTouch: width === 390,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (r.url() !== url && !r.url().startsWith("data:")) errors.push(r.url());
    });
    await page.goto(url + "#llm");
    const password = page.getByLabel("Demo password");
    const enter = page.getByRole("button", { name: "Sign in" });
    await expect(password).toHaveValue("bibliotheca-demo");
    await expect(password).toHaveAttribute("type", "password");
    await expect(page.locator("iframe")).toHaveCount(0);
    if (width === 390) {
      await password.fill("wrong");
      await enter.click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page.locator("iframe")).toHaveCount(0);
      await password.fill("bibliotheca-demo");
      await password.press("Enter");
    } else await enter.click();
    const frame = page.frameLocator("iframe");
    const token = frame.getByRole("button", { name: "cat", exact: true });
    await expect(token).toHaveAttribute("aria-pressed", "false");
    if (width === 390) await token.tap();
    else await token.click();
    await expect(token).toHaveAttribute("aria-pressed", "true");
    await expect(frame.locator(".column").filter({ hasText: "×" })).toHaveCount(
      3,
    );
    await frame.getByText("Output", { exact: true }).click();
    await frame.getByRole("slider").press("End");
    await expect(frame.locator("output")).toHaveText("2.0");
    await page.getByLabel("Search artifacts").fill("TLS");
    await expect(page.locator("nav button")).toHaveCount(1);
    const tls = page.getByRole("button", { name: /How TLS/ });
    if (width === 390) await tls.tap();
    else await tls.click();
    const hello = frame.getByText("ServerHello", { exact: true });
    if (width === 390) await hello.tap();
    else await hello.click();
    await expect(frame.getByText("Agree on handshake keys")).toBeVisible();
    await page.getByLabel("Search artifacts").clear();
    await page.getByRole("button", { name: "Reports" }).click();
    await page.getByRole("button", { name: /Two catches/ }).click();
    await expect(frame.getByText("What to watch next")).toBeVisible();
    await expect
      .poll(() => frame.locator("img").evaluate((i) => i.naturalWidth))
      .toBeGreaterThan(0);
    await page.getByLabel("Revision").selectOption("1");
    await expect(frame.getByText("What to watch next")).toHaveCount(0);
    await page.getByRole("button", { name: /Comments/ }).click();
    await expect(page.getByText(/measure whether/)).toBeVisible();
    await expect(page.locator("form")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(password).toHaveValue("bibliotheca-demo");
    await enter.click();
    await expect(frame.getByText("What to watch next")).toBeVisible();
    await page.reload();
    await expect(enter).toBeVisible();
    expect(errors).toEqual([]);
    await page.close();
    console.log("Offline demo verified at " + width + "px");
  }
} finally {
  await browser.close();
}
