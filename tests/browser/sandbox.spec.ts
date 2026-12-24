import { test, expect, publish, login } from "./fixtures";
const hostileHtml = `<!doctype html>
<html><body>
<button id="control" onclick="this.textContent = 'Control worked'">Run control</button>
<button id="navigate" onclick="attemptTopNavigation()">Attempt top navigation</button>
<script>
  function attemptTopNavigation() {
    document.body.dataset.topNavigation = 'attempted';
    try {
      top.location.href = 'https://example.invalid/top-navigation-test';
      setTimeout(() => { document.body.dataset.topNavigation = 'blocked'; }, 0);
    } catch {
      document.body.dataset.topNavigation = 'blocked';
    }
  }
  if (window === top) {
    document.body.dataset.parentAccess = 'not-applicable';
  } else {
    try { void parent.document.body; document.body.dataset.parentAccess = 'allowed'; } catch { document.body.dataset.parentAccess = 'blocked'; }
  }
  try { void opener.document.body; document.body.dataset.openerAccess = 'allowed'; } catch { document.body.dataset.openerAccess = 'blocked'; }
  try { localStorage.setItem('artifact-test', 'value'); document.body.dataset.storageAccess = 'allowed'; } catch { document.body.dataset.storageAccess = 'blocked'; }
  fetch('https://example.invalid/artifact-network-test').then(() => document.body.dataset.networkAccess = 'allowed').catch(() => document.body.dataset.networkAccess = 'blocked');
  document.body.dataset.popupAccess = window.open('https://example.invalid/popup-test') === null ? 'blocked' : 'allowed';
  const form = document.createElement('form'); form.method = 'POST'; form.action = 'https://example.invalid/form-test'; document.body.append(form); try { form.submit(); setTimeout(() => { document.body.dataset.formAccess = 'blocked'; }, 0); } catch { document.body.dataset.formAccess = 'blocked'; }
  document.body.dataset.topNavigation = 'not-attempted';
</script>
</body></html>`;

test("interactive HTML works embedded and directly while browser capabilities stay blocked", async ({
  page,
  context,
}) => {
  let externalRequests = 0;
  await context.route("https://example.invalid/**", async (route) => {
    externalRequests += 1;
    await route.abort();
  });
  await login(page);
  await publish(page, {
    title: "Sandbox test",
    slug: "sandbox-test",
    name: "sandbox.html",
    mimeType: "text/html",
    buffer: Buffer.from(hostileHtml),
  });
  await expect(page.getByText("sandbox-test", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Preview Sandbox test" }).click();
  const trustedShell = page.frameLocator(
    'iframe[title="Preview Sandbox test"]',
  );
  await expect(
    trustedShell.getByRole("heading", { name: "Sandbox test" }),
  ).toBeVisible();
  const rawFrameElement = trustedShell.locator(
    'iframe[title="Artifact preview"]',
  );
  await expect(rawFrameElement).toHaveAttribute("sandbox", "allow-scripts");
  const rawFrame = trustedShell.frameLocator(
    'iframe[title="Artifact preview"]',
  );
  await expect(rawFrame.locator("body")).toHaveAttribute(
    "data-parent-access",
    "blocked",
  );
  await expect(rawFrame.locator("body")).toHaveAttribute(
    "data-storage-access",
    "blocked",
  );
  await expect(rawFrame.locator("body")).toHaveAttribute(
    "data-network-access",
    "blocked",
  );
  await expect(rawFrame.locator("body")).toHaveAttribute(
    "data-top-navigation",
    "not-attempted",
  );
  await expect(rawFrame.locator("body")).toHaveAttribute(
    "data-popup-access",
    "blocked",
  );
  await expect(rawFrame.locator("body")).toHaveAttribute(
    "data-form-access",
    "blocked",
  );
  await expect(rawFrame.locator("body")).toHaveAttribute(
    "data-opener-access",
    "blocked",
  );
  await rawFrame
    .getByRole("button", { name: "Attempt top navigation" })
    .click();
  await expect(rawFrame.locator("body")).toHaveAttribute(
    "data-top-navigation",
    "blocked",
  );
  await rawFrame.getByRole("button", { name: "Run control" }).click();
  await expect(
    rawFrame.getByRole("button", { name: "Control worked" }),
  ).toBeVisible();
  expect(externalRequests).toBe(0);
  await expect(page).toHaveURL(
    /^http:\/\/admin\.localhost:\d+\/\?view=[a-f0-9-]{36}$/,
  );

  const directPagePromise = context.waitForEvent("page");
  await trustedShell.getByRole("link", { name: "Open directly" }).click();
  const directPage = await directPagePromise;
  await directPage.bringToFront();
  await directPage.waitForLoadState("domcontentloaded");
  await expect(directPage).toHaveURL(/\/a\/sandbox-test$/);
  await expect(
    directPage.getByRole("heading", { name: "Sandbox test" }),
  ).toBeVisible();
  expect(await directPage.evaluate(() => window.parent === window)).toBe(true);
  expect(await directPage.evaluate(() => window.opener === null)).toBe(true);
  const directFrameElement = directPage.locator(
    'iframe[title="Artifact preview"]',
  );
  await expect(directFrameElement).toHaveAttribute("sandbox", "allow-scripts");
  const directFrame = directPage.frameLocator(
    'iframe[title="Artifact preview"]',
  );
  await expect(directFrame.locator("body")).toHaveAttribute(
    "data-parent-access",
    "blocked",
  );
  await expect(directFrame.locator("body")).toHaveAttribute(
    "data-opener-access",
    "blocked",
  );
  await expect(directFrame.locator("body")).toHaveAttribute(
    "data-storage-access",
    "blocked",
  );
  await expect(directFrame.locator("body")).toHaveAttribute(
    "data-network-access",
    "blocked",
  );
  await expect(directFrame.locator("body")).toHaveAttribute(
    "data-form-access",
    "blocked",
  );
  await expect(directFrame.locator("body")).toHaveAttribute(
    "data-popup-access",
    "blocked",
  );
  await directFrame.getByRole("button", { name: "Run control" }).click();
  await expect(
    directFrame.getByRole("button", { name: "Control worked" }),
  ).toBeVisible();
  await directFrame
    .getByRole("button", { name: "Attempt top navigation" })
    .click();
  await expect(directFrame.locator("body")).toHaveAttribute(
    "data-top-navigation",
    "blocked",
  );
  await directPage.waitForTimeout(250);
  await expect(directPage).toHaveURL(/\/a\/sandbox-test$/);
  await expect(
    directPage.getByRole("heading", { name: "Sandbox test" }),
  ).toBeVisible();
  expect(externalRequests).toBe(0);
});
