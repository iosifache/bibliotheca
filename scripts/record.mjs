// Film real browser states. Frame counts set the pace independently of CI speed.
import { chromium, expect } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdtemp,
  readFile,
  rm,
  writeFile,
  mkdir,
  copyFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { once } from "node:events";
import { architecture, architectureReport } from "../demo/architecture.ts";
import { draft, question, reply } from "../demo/review.ts";

const ffmpeg = process.env.FFMPEG || "ffmpeg";
execFileSync(ffmpeg, ["-version"]);
const admin = "http://admin.localhost:3297";
const viewport = { width: 1280, height: 800 };
const tmp = await mkdtemp(join(tmpdir(), "bibliotheca-film-"));
const password = randomUUID(),
  token = randomUUID();
const service = spawn(process.execPath, ["dist/server/index.js"], {
  env: {
    PATH: process.env.PATH,
    DATA_DIR: tmp,
    HOST: "127.0.0.1",
    PORT: "3297",
    ADMIN_ORIGIN: admin,
    CONTENT_ORIGIN: "http://content.localhost:3297",
    ADMIN_PASSWORD: password,
    MCP_BEARER_TOKEN: token,
    NODE_ENV: "test",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
const client = new Client({ name: "demo", version: "1" });
let browser;
try {
  await Promise.race([
    once(service.stdout, "data"),
    once(service, "exit").then(() => {
      throw Error("Could not start demo server");
    }),
  ]);
  await client.connect(
    new StreamableHTTPClientTransport(new URL(admin + "/mcp"), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }),
  );
  async function publish(title, slug, filename, contents, folder, provenance) {
    const file = contents ?? (await readFile("demo/examples/" + filename));
    const result = await client.callTool({
      name: "publish",
      arguments: {
        title,
        slug,
        filename,
        folder,
        ...provenance,
        contentBase64: Buffer.from(file).toString("base64"),
      },
    });
    if (result.isError) throw Error("Publish failed for " + filename);
    return JSON.parse(result.content[0].text).id;
  }
  await client.callTool({
    name: "create_folder",
    arguments: { path: "/Reports" },
  });
  await publish("Inside a language model", "llm", "llm.html");
  await publish("How TLS 1.3 works", "tls", "tls.html");
  browser = await chromium.launch({ channel: "chrome" });
  const owner = await browser.newPage({ viewport });
  const guest = await browser.newPage({ viewport });
  const sample = await browser.newPage({ viewport, offline: true });
  const stage = await browser.newPage({
    viewport: { width: 1280, height: 872 },
  });
  await stage.setContent(
    `<style>*{box-sizing:border-box}body{margin:0;background:#171821;color:white;font:21px system-ui}img{display:block}footer{height:72px;display:flex;align-items:center;gap:26px;padding:0 34px}strong{color:#abefda;font:600 15px monospace;letter-spacing:2px}i{position:absolute;border:2px solid #df1526;background:#ff243b80;box-shadow:0 0 0 1px #fff;width:18px;height:18px;border-radius:50%;transform:translate(-50%,-50%)}</style><img width="1280" height="800"><i hidden></i><footer><strong></strong><span></span></footer>`,
  );
  const frames = [];
  async function shot(page, who, caption, seconds, target) {
    if (seconds >= 1) await page.waitForTimeout(300);
    const png = await page.screenshot({ animations: "disabled" });
    const box = await target?.boundingBox();
    await stage.evaluate(
      async ({ data, who, caption, box }) => {
        const img = document.querySelector("img");
        img.src = "data:image/png;base64," + data;
        await img.decode();
        document.querySelector("strong").textContent = who;
        document.querySelector("span").textContent = caption;
        const pointer = document.querySelector("i");
        pointer.hidden = !box;
        if (box) {
          pointer.style.left = box.x + box.width * 0.85 + "px";
          pointer.style.top = box.y + box.height / 2 + "px";
        }
      },
      { data: png.toString("base64"), who, caption, box },
    );
    async function capture(duration) {
      const name = "frame" + frames.length + ".png";
      await stage.screenshot({ path: join(tmp, name) });
      frames.push({ name, seconds: duration });
    }
    if (box) {
      // Ease a focus ring onto the actual browser control, then pulse on click.
      for (let i = 0; i < 12; i++) {
        await stage.evaluate((i) => {
          const ring = document.querySelector("i");
          const distance = (1 - i / 11) ** 3;
          ring.style.opacity = String(Math.min(1, (i + 1) / 4));
          ring.style.transform =
            "translate(-50%,-50%) translate(" +
            -130 * distance +
            "px," +
            38 * distance +
            "px) scale(" +
            (1 + 0.22 * Math.sin((i / 11) * Math.PI)) +
            ")";
        }, i);
        await capture(0.04);
      }
      await capture(seconds - 0.6);
      await stage.evaluate(
        () =>
          (document.querySelector("i").style.transform =
            "translate(-50%,-50%) scale(.6)"),
      );
      await capture(0.12);
    } else await capture(seconds);
    if (seconds >= 1) console.log(who, caption);
  }
  await mkdir("demo/assets", { recursive: true });
  await sample.goto(pathToFileURL(resolve("dist/demo/index.html")).href);
  const enter = sample.getByRole("button", { name: "Sign in" });
  await expect(sample.getByLabel("Demo password")).toHaveValue(
    "bibliotheca-demo",
  );
  await shot(
    sample,
    "DEMO",
    "Sign in with the prefilled demo password.",
    2,
    enter,
  );
  await enter.click();
  const guide = sample.getByRole("button", {
    name: "Inside a language model",
    exact: true,
  });
  await expect(guide).toBeVisible();
  await expect(sample.locator("iframe")).toHaveCount(0);
  await sample.screenshot({ path: join(tmp, "preview.png") });
  await shot(
    sample,
    "DEMO",
    "Start at the library root. Browse files and folders.",
    2.1,
    sample.getByRole("button", { name: "Settings" }),
  );
  await sample.getByRole("button", { name: "Settings" }).click();
  await sample.getByRole("button", { name: "Dark", exact: true }).click();
  await shot(
    sample,
    "DEMO",
    "Choose light, dark or your system theme in Settings.",
    1.7,
    sample.getByRole("button", { name: "Dark", exact: true }),
  );
  await sample.getByRole("button", { name: "Close", exact: true }).click();
  await shot(sample, "DEMO", "Open a guide from the library.", 1.2, guide);
  await guide.click();
  const frame = sample
    .frameLocator('iframe[title^="Preview "]')
    .frameLocator("#preview");
  await expect(
    frame.getByText("Context flows from left to right"),
  ).toBeVisible();

  await shot(
    sample,
    "DEMO",
    "Explore a language model, one token at a time.",
    1.4,
    frame.getByRole("button", { name: "cat", exact: true }),
  );
  await frame.getByRole("button", { name: "cat", exact: true }).click();
  await shot(
    sample,
    "DEMO",
    "Future tokens disappear from the attention weights.",
    1.4,
  );
  await sample.getByRole("button", { name: "Close", exact: true }).click();
  const tls = sample.getByRole("button", {
    name: "How TLS 1.3 works",
    exact: true,
  });
  await shot(
    sample,
    "DEMO",
    "Return to the library to open the TLS guide.",
    1.3,
    tls,
  );
  await tls.click();
  await frame.getByText("ServerHello", { exact: true }).click();
  await shot(
    sample,
    "DEMO",
    "Step through a TLS handshake.",
    1.9,
    frame.getByText("ServerHello", { exact: true }),
  );
  await owner.goto(admin);
  await owner.getByLabel("Admin password").fill(password);
  const btn = (p, name) =>
    p.getByRole("button", { name, exact: typeof name === "string" });
  await btn(owner, "Sign in").click();
  await expect(
    owner.getByText("How TLS 1.3 works", { exact: true }),
  ).toBeVisible();
  await shot(
    owner,
    "OWNER",
    "Switch to a live server with two private guides.",
    1.4,
  );
  const [before, after] = architecture.versions;
  const filename = architecture.slug + ".html";
  const id = await publish(
    architecture.title,
    architecture.slug,
    filename,
    architectureReport(before),
    undefined,
    { repository: architecture.repository, source: before.source },
  );
  await btn(owner, "Refresh").click();
  const codeRow = owner
    .getByRole("row")
    .filter({ hasText: architecture.title });
  const git = codeRow.getByRole("link", { name: /Git commit/ });
  const commitLink = (version) =>
    architecture.repository + "/commit/" + version.source.commit;
  await expect(git).toHaveAttribute("href", commitLink(before));
  await shot(
    owner,
    "MCP",
    "An agent publishes a report linked to its source commit.",
    2.5,
    git,
  );
  const dialog = owner.getByRole("dialog");
  await btn(codeRow, "Edit details for " + architecture.title).click();
  const repository = dialog.getByLabel("Source repository");
  await expect(repository).toHaveValue(architecture.repository);
  await shot(
    owner,
    "OWNER",
    "Edit details shows the repository shared by all revisions.",
    2.5,
    repository,
  );
  await btn(dialog, "Cancel").click();
  const architectureFrame = owner
    .frameLocator('iframe[title="Preview Bibliotheca architecture"]')
    .frameLocator("#preview");
  await btn(codeRow, architecture.title).click();
  await expect(architectureFrame.getByText(before.result)).toBeVisible();
  await shot(
    owner,
    "V1",
    "The first report explains why plain HTTP previews failed.",
    3,
  );
  await btn(dialog, "Close").click();

  const body = Buffer.from(architectureReport(after));
  const prepared = await client.callTool({
    name: "prepare_replace",
    arguments: {
      id,
      filename,
      sizeBytes: body.length,
      sha256: createHash("sha256").update(body).digest("hex"),
      idempotencyKey: randomUUID(),
      source: after.source,
    },
  });
  if (prepared.isError)
    throw Error("Could not prepare the architecture revision");
  const { uploadUrl } = JSON.parse(prepared.content[0].text);
  if (new URL(uploadUrl).origin !== admin)
    throw Error("Unexpected upload host");
  const upload = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/octet-stream",
    },
    body,
    redirect: "error",
  });
  if (!upload.ok) throw Error("Revision upload failed: " + upload.status);
  await btn(owner, "Refresh").click();
  await expect(git).toHaveAttribute("href", commitLink(after));
  const history = btn(codeRow, "Version history for " + architecture.title);
  await shot(
    owner,
    "MCP",
    "The agent uploads a new revision with the fix’s commit hash.",
    2.4,
    history,
  );
  await history.click();
  for (const version of architecture.versions) {
    await expect(
      dialog.getByRole("link", { name: version.source.commit.slice(0, 12) }),
    ).toHaveAttribute("href", commitLink(version));
  }
  await shot(
    owner,
    "OWNER",
    "Each revision links to the exact commit used to generate it.",
    3,
    dialog.getByRole("link", { name: after.source.commit.slice(0, 12) }),
  );
  await btn(dialog, "Close").click();
  await btn(codeRow, architecture.title).click();
  await expect(architectureFrame.getByText(after.result)).toBeVisible();
  await shot(
    owner,
    "V2",
    "The updated report shows how the preview now loads.",
    3,
  );
  await btn(dialog, "Close").click();

  const report = await readFile("demo/examples/flight-16.md", "utf8");
  const title = "Two catches, one flight";
  await publish(title, "flight-16", "flight-16.md", draft(report), "/Reports");
  await owner.reload();
  const reports = btn(owner, /Reports/);
  await expect(reports).toContainText("1");
  await shot(
    owner,
    "MCP",
    "An agent files a flight report in /Reports.",
    1.7,
    reports,
  );
  await reports.click();
  const row = owner.getByRole("row").filter({ hasText: title });
  await expect(row.getByText("Private", { exact: true })).toBeVisible();
  await shot(
    owner,
    "MCP",
    "New reports are private. Choose who gets the link.",
    2,
    btn(row, "Share " + title),
  );
  await btn(row, "Share " + title).click();
  await dialog.getByLabel(/Allow unverified/).check();
  await dialog
    .getByLabel(/Expires at/)
    .fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16));
  const create = btn(dialog, "Create share link");
  await shot(
    owner,
    "OWNER",
    "Allow comments and set the link to expire in a week.",
    2,
    create,
  );
  await create.click();
  const field = dialog.locator("input[readonly]");
  await field.waitFor();
  const link = await field.inputValue();
  await btn(dialog, "Close").click();
  await guest.goto(link);
  const doc = guest.frameLocator('iframe[title="Artifact preview"]');
  await expect(doc.getByText("What changed")).toBeAttached();
  await expect
    .poll(() => doc.locator("img").evaluate((i) => i.naturalWidth))
    .toBeGreaterThan(0);
  await shot(
    guest,
    "GUEST",
    "A reader opens the link without signing in.",
    2,
    btn(guest, /Comments/),
  );
  await btn(guest, /Comments/).click();
  await guest.getByPlaceholder("Display name (unverified)").fill("Alex");
  const input = guest.getByPlaceholder("Add a plain-text comment");
  for (let i = 3; i < question.length; i += 3) {
    await input.fill(question.slice(0, i));
    await shot(
      guest,
      "GUEST",
      "A guest asks about the economics of reuse.",
      0.08,
    );
  }
  await input.fill(question);
  await shot(
    guest,
    "GUEST",
    "“How would we measure whether recovery pays off?”",
    2,
    btn(guest, "Post comment"),
  );
  await btn(guest, "Post comment").click();
  await expect(guest.getByText(question, { exact: true })).toBeVisible();
  await shot(guest, "GUEST", "Feedback stays with the report.", 1.4);
  await btn(owner, "All shared").click();
  await expect(row.getByTitle("Unread comments")).toHaveText("1");
  await shot(
    owner,
    "OWNER",
    "All shared shows active links and unread feedback.",
    1.7,
    btn(row, "Comments for " + title),
  );
  await btn(row, "Comments for " + title).click();
  await expect(dialog.getByText(question)).toBeVisible();
  await shot(
    owner,
    "OWNER",
    "The owner sees the question in Bibliotheca.",
    1.4,
  );
  await btn(dialog, "Close").click();
  await btn(row, "Replace " + title).click();
  await dialog
    .getByLabel("New file")
    .setInputFiles("demo/examples/flight-16.md");
  await shot(
    owner,
    "OWNER",
    "Replace the draft with a revised analysis.",
    2.1,
    btn(dialog, "Replace file"),
  );
  await btn(dialog, "Replace file").click();
  await expect(dialog).toHaveCount(0);
  await btn(row, "Version history for " + title).click();
  await expect(dialog.getByText("v2 · Current")).toBeVisible();
  await shot(
    owner,
    "OWNER",
    "Preview, download or restore a previous revision.",
    1.9,
    btn(dialog, "Restore"),
  );
  await btn(dialog, "Close").click();
  await btn(row, "Comments for " + title).click();
  await dialog.getByLabel("Owner comment").fill(reply);
  await btn(dialog, "Post as owner").click();
  await expect(dialog.getByText(reply)).toBeVisible();
  await btn(dialog, "Close").click();
  // Reopen the exact URL without relying on the first guest's session cookie.
  const returning = await browser.newPage({ viewport });
  await returning.goto(link);
  const updated = returning.frameLocator('iframe[title="Artifact preview"]');
  const analysis = updated.getByText("What to watch next");
  await expect(analysis).toBeAttached();
  await expect
    .poll(() => updated.locator("img").evaluate((i) => i.naturalWidth))
    .toBeGreaterThan(0);
  await shot(
    returning,
    "GUEST",
    "Open the original link again.",
    2,
    btn(returning, /Comments/),
  );
  await btn(returning, /Comments/).click();
  await expect(returning.getByText(question, { exact: true })).toBeVisible();
  await expect(returning.getByText(reply, { exact: true })).toBeVisible();
  await analysis.evaluate((node) => node.scrollIntoView());
  await expect(analysis).toBeInViewport();
  await shot(
    returning,
    "GUEST",
    "Same link. New analysis. The original conversation is still here.",
    3.6,
  );

  // Check revocation off camera after the successful review.
  await btn(row, "Share " + title).click();
  await btn(dialog, "Revoke").click();
  await btn(owner, "Revoke link").click();
  await expect(owner.getByText("This artifact is private.")).toBeVisible();
  await returning.reload();
  await expect(
    returning.getByText(/invalid, expired, or revoked/),
  ).toBeVisible();
  const logo = (await readFile("src/client/public/bibliotheca.svg")).toString(
    "base64",
  );
  await stage.setViewportSize({ width: 1280, height: 640 });
  await stage.setContent(
    `<style>body{margin:0;background:#151627;color:#fff;display:grid;place-content:center;height:100vh;text-align:center;font:32px system-ui}img{margin:auto;filter:invert(1)}h1{font:bold 94px system-ui;letter-spacing:-5px;margin:15px 0}p{color:#a7edd9;margin:5px 0}</style><img width="136" src="data:image/svg+xml;base64,${logo}"><h1>Bibliotheca</h1><p>One report. One link. Every revision.</p>`,
  );
  await stage.screenshot({ path: join(tmp, "social-preview.png") });
  await stage.setViewportSize({ width: 1280, height: 872 });
  await stage.screenshot({ path: join(tmp, "end.png") });
  frames.push({ name: "end.png", seconds: 2 });
  await writeFile(
    join(tmp, "shots.txt"),
    frames
      .map((f) => "file " + f.name + "\nduration " + f.seconds + "\n")
      .join("") + "file end.png\n",
  );
  execFileSync(
    ffmpeg,
    [
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-i",
      "shots.txt",
      "-vf",
      "fps=25",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      "-crf",
      "17",
      "-movflags",
      "+faststart",
      "demo.mp4",
    ],
    { cwd: tmp },
  );
  execFileSync(
    ffmpeg,
    [
      "-loglevel",
      "error",
      "-i",
      "demo.mp4",
      "-vf",
      "fps=5,scale=880:-2",
      "-c:v",
      "libwebp_anim",
      "-quality",
      "78",
      "-loop",
      "0",
      "demo.webp",
    ],
    { cwd: tmp },
  );
  for (const file of [
    "preview.png",
    "social-preview.png",
    "demo.mp4",
    "demo.webp",
  ])
    await copyFile(join(tmp, file), "demo/assets/" + file);
} finally {
  await client.close();
  await browser?.close();
  service.kill();
  await rm(tmp, { recursive: true, force: true });
}
