import { expect, test } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const hostileHtml = `<!doctype html>
<html><body>
<button id="control" onclick="this.textContent = 'Control worked'">Run control</button>
<button id="navigate" onclick="attemptTopNavigation()">Attempt top navigation</button>
<p id="annotatable">Selectable annotation text</p>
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

async function signInAndPublish(page: import("@playwright/test").Page) {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Bibliotheca" }),
  ).toBeVisible();
  await page.getByLabel("Admin password").fill("browser-fixture-pass");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Bibliotheca" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Artifacts" })).toBeVisible();

  await page.getByRole("button", { name: "Publish" }).click();
  await page.getByLabel("Title").fill("Sandbox test");
  await page.getByLabel("Slug").fill("sandbox-test");
  await page.getByLabel("File", { exact: true }).setInputFiles({
    name: "sandbox.html",
    mimeType: "text/html",
    buffer: Buffer.from(hostileHtml),
  });
  await page.getByRole("button", { name: "Publish privately" }).click();
  await expect(page.getByText("sandbox-test", { exact: true })).toBeVisible();
  await expect(page.getByText("Private", { exact: true })).toBeVisible();
}

test("interactive HTML works embedded and directly while browser capabilities stay blocked", async ({
  page,
  context,
}) => {
  let externalRequests = 0;
  await context.route("https://example.invalid/**", async (route) => {
    externalRequests += 1;
    await route.abort();
  });
  await signInAndPublish(page);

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
  await rawFrame.locator("#annotatable").evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  await trustedShell
    .getByPlaceholder("Add an annotation")
    .fill("Selection annotation");
  await trustedShell.getByRole("button", { name: "Save annotation" }).click();
  await expect(
    trustedShell.getByText("Selection annotation", { exact: true }),
  ).toBeVisible();
  await expect(
    rawFrame.locator("mark[data-artifact-annotation]"),
  ).toContainText("Selectable annotation text");
  expect(externalRequests).toBe(0);
  await expect(page).toHaveURL(
    /^http:\/\/admin\.localhost:3217\/\?view=[a-f0-9-]{36}$/,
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
  await expect(
    directFrame.locator("mark[data-artifact-annotation]"),
  ).toContainText("Selectable annotation text");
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

test("MCP publication appears privately in the admin catalog", async ({
  page,
}) => {
  const client = new Client({ name: "browser-acceptance", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(
    new URL("http://admin.localhost:3217/mcp"),
    {
      requestInit: {
        headers: { Authorization: "Bearer fixture-bearer-value" },
      },
    },
  );
  await client.connect(transport);
  try {
    const result = await client.callTool({
      name: "publish",
      arguments: {
        title: "MCP browser artifact",
        slug: "mcp-browser-artifact",
        filename: "mcp.md",
        contentBase64: Buffer.from("# Published through MCP").toString(
          "base64",
        ),
      },
    });
    expect(result.isError).not.toBe(true);
  } finally {
    await client.close();
  }

  await page.goto("/");
  await page.getByLabel("Admin password").fill("browser-fixture-pass");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByText("MCP browser artifact", { exact: true }),
  ).toBeVisible();
  const artifactRow = page.getByRole("row").filter({
    has: page.getByText("MCP browser artifact", { exact: true }),
  });
  await expect(artifactRow.getByText("Private", { exact: true })).toBeVisible();
});

test("tokenized sharing, replacement, guest comments, view-only mode, and revocation work in browsers", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.getByLabel("Admin password").fill("browser-fixture-pass");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Artifacts" })).toBeVisible();

  await page.getByRole("button", { name: "Publish" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Browser share lifecycle");
  await dialog.getByLabel("Slug").fill("browser-share-lifecycle");
  await dialog.getByLabel("File", { exact: true }).setInputFiles({
    name: "shared.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Original shared body"),
  });
  await dialog.getByRole("button", { name: "Publish privately" }).click();
  const row = page.getByRole("row").filter({
    has: page.getByText("Browser share lifecycle", { exact: true }),
  });
  await expect(row).toBeVisible();

  const guestContext = await browser.newContext();
  const barePage = await guestContext.newPage();
  await barePage.goto(
    "http://content.localhost:3217/a/browser-share-lifecycle",
  );
  await expect(
    barePage.getByText("This share link is invalid, expired, or revoked."),
  ).toBeVisible();
  await barePage.close();

  await row
    .getByRole("button", { name: "Share Browser share lifecycle" })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Allow unverified guests with the link to comment")
    .check();
  await dialog.getByRole("button", { name: "Create share link" }).click();
  const shareLink = await dialog.locator("input[readonly]").inputValue();
  expect(shareLink).toMatch(/\/a\/browser-share-lifecycle#t=/);
  await dialog.getByRole("button", { name: "Close" }).click();

  const guestPage = await guestContext.newPage();
  await guestPage.goto(shareLink);
  await expect(
    guestPage.getByRole("heading", { name: "Browser share lifecycle" }),
  ).toBeVisible();
  let guestPreview = guestPage.frameLocator('iframe[title="Artifact preview"]');
  await expect(
    guestPreview.getByRole("heading", { name: "Original shared body" }),
  ).toBeVisible();
  const sharedDirectPagePromise = guestContext.waitForEvent("page");
  await guestPage.getByRole("link", { name: "Open directly" }).click();
  const sharedDirectPage = await sharedDirectPagePromise;
  await expect(
    sharedDirectPage.getByRole("heading", {
      name: "Browser share lifecycle",
    }),
  ).toBeVisible();
  await expect(
    sharedDirectPage
      .frameLocator('iframe[title="Artifact preview"]')
      .getByRole("heading", { name: "Original shared body" }),
  ).toBeVisible();
  await expect(sharedDirectPage).toHaveURL(/\/a\/browser-share-lifecycle$/);
  await sharedDirectPage.close();
  await guestPage.getByRole("button", { name: /Comments/ }).click();
  await expect(guestPage.locator("#commentsPanel")).toHaveAttribute(
    "aria-hidden",
    "false",
  );
  await guestPage.getByPlaceholder("Display name (unverified)").fill("Guest");
  await guestPage
    .getByPlaceholder("Add a plain-text comment")
    .fill("Guest browser comment");
  await guestPage.getByRole("button", { name: "Post" }).click();
  await expect(
    guestPage.getByText("Guest browser comment", { exact: true }),
  ).toBeVisible();

  await row
    .getByRole("button", { name: "Comments for Browser share lifecycle" })
    .click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText("Guest browser comment", { exact: true }),
  ).toBeVisible();
  await dialog.getByLabel("Owner comment").fill("Owner browser comment");
  await dialog.getByRole("button", { name: "Post as owner" }).click();
  await expect(
    dialog.getByText("Owner browser comment", { exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();

  await row
    .getByRole("button", { name: "Replace Browser share lifecycle" })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("New file").setInputFiles({
    name: "replacement.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Replacement shared body"),
  });
  await dialog.getByRole("button", { name: "Replace file" }).click();

  await guestPage.reload();
  guestPreview = guestPage.frameLocator('iframe[title="Artifact preview"]');
  await expect(
    guestPreview.getByRole("heading", { name: "Replacement shared body" }),
  ).toBeVisible();
  await guestPage.getByRole("button", { name: /Comments/ }).click();
  await expect(
    guestPage.getByText("Guest browser comment", { exact: true }),
  ).toBeVisible();
  await expect(
    guestPage.getByText("Owner browser comment", { exact: true }),
  ).toBeVisible();

  await row
    .getByRole("button", { name: "Share Browser share lifecycle" })
    .click();
  dialog = page.getByRole("dialog");
  await expect(dialog.locator("input[readonly]")).toHaveValue(shareLink);
  await dialog
    .getByLabel("Allow unverified guests with the link to comment")
    .uncheck();
  await dialog.getByRole("button", { name: "Save settings" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();

  await guestPage.reload();
  await expect(guestPage.getByRole("button", { name: "Post" })).toHaveCount(0);
  const viewOnlyWrite = await guestPage.evaluate(async () => {
    const response = await fetch("/a/browser-share-lifecycle/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ displayName: "Denied", body: "Denied" }),
    });
    return { status: response.status, body: await response.json() };
  });
  expect(viewOnlyWrite.status).toBe(403);
  expect(viewOnlyWrite.body.error.code).toBe("comments_disabled");

  await row
    .getByRole("button", { name: "Share Browser share lifecycle" })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Revoke" }).click();
  const confirmation = page
    .getByRole("dialog")
    .filter({ hasText: "Revoke sharing?" });
  await confirmation.getByRole("button", { name: "Revoke link" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();

  const revokedWrite = await guestPage.evaluate(async () => {
    const response = await fetch("/a/browser-share-lifecycle/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ displayName: "Denied", body: "Denied" }),
    });
    return { status: response.status, body: await response.json() };
  });
  expect(revokedWrite.status).toBe(404);
  expect(revokedWrite.body.error.code).toBe("not_found");
  const revokedMetaStatus = await guestPage.evaluate(async () =>
    fetch("/a/browser-share-lifecycle/meta").then(
      (response) => response.status,
    ),
  );
  expect(revokedMetaStatus).toBe(404);
  await guestPage.reload();
  await expect(
    guestPage.getByText("This share link is invalid, expired, or revoked."),
  ).toBeVisible();
  const oldLinkPage = await guestContext.newPage();
  await oldLinkPage.goto(shareLink);
  await expect(
    oldLinkPage.getByText("This share link is invalid, expired, or revoked."),
  ).toBeVisible();
  await guestContext.close();
});

test("owner UI supports folders, replacement, sharing, comments, revocation, and deletion", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: "http://admin.localhost:3217",
  });
  await page.goto("/");
  await page.getByLabel("Admin password").fill("browser-fixture-pass");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Artifacts" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Access settings" }).click();
  let dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Access settings" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("textbox", { name: "MCP URL", exact: true }),
  ).toHaveValue("http://admin.localhost:3217/mcp");
  await expect(
    dialog.getByLabel("MCP bearer credential", { exact: true }),
  ).toHaveCount(0);
  await dialog.getByLabel("Token name").fill("Desktop");
  await dialog.getByRole("button", { name: "Create token" }).click();
  await expect(
    dialog.getByLabel("MCP bearer credential", { exact: true }),
  ).toHaveValue(/^[A-Za-z0-9_-]{43}$/);
  await expect(dialog.locator("pre")).toContainText('"mcpServers"');
  await expect(dialog.locator("pre")).toContainText(
    "Bearer " +
      (await dialog
        .getByLabel("MCP bearer credential", { exact: true })
        .inputValue()),
  );
  expect(
    await dialog.evaluate(
      (element) => element.scrollWidth <= element.clientWidth + 1,
    ),
  ).toBe(true);
  expect(
    await dialog
      .locator("pre")
      .evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
  ).toBe(true);
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.getByRole("button", { name: "Folders" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("New folder name").fill("UI Folder");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog.getByText("UI Folder", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Publish" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("UI operations");
  await dialog.getByLabel("Slug").fill("ui-operations");
  await dialog.getByLabel("Folder").selectOption({ label: "UI Folder" });
  await dialog.getByLabel("File", { exact: true }).setInputFiles({
    name: "operations.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Original UI body"),
  });
  await dialog.getByRole("button", { name: "Publish privately" }).click();
  const row = page.getByRole("row").filter({
    has: page.getByText("UI operations", { exact: true }),
  });
  await expect(row).toBeVisible();
  await row
    .getByLabel("Folder for UI operations")
    .selectOption({ label: "Unfiled" });
  await expect(row.getByLabel("Folder for UI operations")).toHaveValue("");
  await row
    .getByLabel("Folder for UI operations")
    .selectOption({ label: "UI Folder" });

  await row.getByRole("button", { name: "Replace UI operations" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("New file").setInputFiles({
    name: "replacement.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Replacement quasar from UI"),
  });
  await dialog.getByRole("button", { name: "Replace file" }).click();
  const search = page.getByPlaceholder("Title, slug, or HTML/Markdown text");
  await search.fill("no-catalog-match");
  await expect(row).toHaveCount(0);
  await search.fill("quasar");
  await expect(row).toBeVisible();
  await search.fill("");
  await expect(row).toBeVisible();

  for (const label of ["Title", "Size", "Visibility", "Folder"]) {
    const header = page.getByRole("columnheader", { name: label });
    await header.getByRole("button").click();
    await expect(header).toHaveAttribute("aria-sort", "ascending");
  }
  const updatedHeader = page.getByRole("columnheader", { name: "Updated" });
  await updatedHeader.getByRole("button").click();
  await expect(updatedHeader).toHaveAttribute("aria-sort", "descending");

  await row.getByRole("button", { name: "Share UI operations" }).click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Allow unverified guests with the link to comment")
    .check();
  await dialog.getByRole("button", { name: "Create share link" }).click();
  const shareLink = dialog.locator("input[readonly]");
  await expect(shareLink).toHaveValue(/\/a\/ui-operations#t=/);
  await dialog.getByRole("button", { name: "Copy share link" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    await shareLink.inputValue(),
  );
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(row.getByText("Shared", { exact: true })).toBeVisible();

  await row.getByRole("button", { name: "Comments for UI operations" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Owner comment").fill("Owner UI comment");
  await dialog.getByRole("button", { name: "Post as owner" }).click();
  await expect(
    dialog.getByText("Owner UI comment", { exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();

  await row.getByRole("button", { name: "Share UI operations" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Revoke" }).click();
  const confirmation = page
    .getByRole("dialog")
    .filter({ hasText: "Revoke sharing?" });
  await confirmation.getByRole("button", { name: "Revoke link" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(row.getByText("Private", { exact: true })).toBeVisible();

  await row.getByRole("button", { name: "Delete UI operations" }).click();
  const deleteDialog = page
    .getByRole("dialog")
    .filter({ hasText: "Delete UI operations?" });
  await deleteDialog.getByRole("button", { name: "Delete artifact" }).click();
  await expect(row).toHaveCount(0);

  await page.getByRole("button", { name: "Folders" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Delete folder UI Folder" }).click();
  const folderConfirmation = page
    .getByRole("dialog")
    .filter({ hasText: "Delete UI Folder?" });
  await folderConfirmation
    .getByRole("button", { name: "Delete folder" })
    .click();
  await expect(dialog.getByText("UI Folder", { exact: true })).toHaveCount(0);
});

test("content host does not expose admin or MCP routes", async ({
  request,
}) => {
  const admin = await request.get("http://content.localhost:3217/api/session");
  expect(admin.status()).toBe(404);
  const mcp = await request.post("http://content.localhost:3217/mcp", {
    data: {},
  });
  expect(mcp.status()).toBe(404);
  const unknown = await request.get("http://unknown.localhost:3217/healthz");
  expect(unknown.status()).toBe(421);
});
