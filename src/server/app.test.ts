import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request, { type SuperAgentTest } from "supertest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AppConfig } from "./config.js";
import { createApplication } from "./app.js";

const adminHost = "admin.localhost:3000";
const contentHost = "content.localhost:3000";
const adminOrigin = `http://${adminHost}`;
const contentOrigin = `http://${contentHost}`;

let directory: string;
let application: Awaited<ReturnType<typeof createApplication>>;
let admin: SuperAgentTest;
let csrfToken: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "artifact-app-"));
  const config: AppConfig = {
    port: 3000,
    dataDirectory: directory,
    adminOrigin: new URL(adminOrigin),
    contentOrigin: new URL(contentOrigin),
    adminPassword: "correct-password",
    mcpBearerToken: "valid-mcp-token",
    encryptionKey: Buffer.alloc(32, 9),
    uploadLimitBytes: 1024 * 1024,
    storageLimitBytes: 4 * 1024 * 1024,
    sessionTtlSeconds: 3600,
    shareSessionTtlSeconds: 3600,
    cookieSecure: false,
    trustProxy: false,
  };
  application = await createApplication(config);
  admin = request.agent(application.app);
  const login = await admin
    .post("/api/login")
    .set("Host", adminHost)
    .set("Origin", adminOrigin)
    .send({ password: "correct-password" });
  expect(login.status).toBe(200);
  csrfToken = login.body.csrfToken as string;
});

afterEach(async () => {
  await application.close();
  await fs.rm(directory, { recursive: true, force: true });
});

async function createHtml(
  title = "Interactive chart",
  slug = "interactive-chart",
  body = "<button id='control'>Run</button><script>control.onclick=()=>control.textContent='Done'</script>",
) {
  const response = await admin
    .post("/api/artifacts")
    .set("Host", adminHost)
    .set("Origin", adminOrigin)
    .set("X-CSRF-Token", csrfToken)
    .field("title", title)
    .field("slug", slug)
    .attach("file", Buffer.from(body), {
      filename: `${slug}.html`,
      contentType: "text/html",
    });
  expect(response.status).toBe(201);
  return response.body.artifact as {
    id: string;
    slug: string;
    shared: boolean;
  };
}

async function enableShare(id: string, commentsEnabled: boolean) {
  const response = await admin
    .post(`/api/artifacts/${id}/share`)
    .set("Host", adminHost)
    .set("Origin", adminOrigin)
    .set("X-CSRF-Token", csrfToken)
    .send({ commentsEnabled });
  expect(response.status).toBe(201);
  return response.body.share as { url: string; commentsEnabled: boolean };
}

async function exchangeShare(url: string) {
  const parsed = new URL(url);
  const token = new URLSearchParams(parsed.hash.slice(1)).get("t");
  expect(token).toBeTruthy();
  const content = request.agent(application.app);
  const response = await content
    .post(`${parsed.pathname}/session`)
    .set("Host", contentHost)
    .set("Origin", contentOrigin)
    .send({ token });
  expect(response.status).toBe(204);
  const meta = await content
    .get(`${parsed.pathname}/meta`)
    .set("Host", contentHost);
  expect(meta.status).toBe(200);
  return {
    content,
    path: parsed.pathname,
    token,
    csrfToken: meta.body.csrfToken as string,
  };
}

describe("host and browser security boundaries", () => {
  it("rejects unknown hosts and keeps admin, MCP, and content routes separated", async () => {
    expect(
      (
        await request(application.app)
          .get("/healthz")
          .set("Host", "unknown.localhost")
      ).status,
    ).toBe(421);
    expect(
      (
        await request(application.app)
          .get("/healthz")
          .set("Host", adminHost)
          .set("X-Forwarded-Host", contentHost)
      ).status,
    ).toBe(421);
    expect(
      (
        await request(application.app)
          .get("/api/session")
          .set("Host", contentHost)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(application.app)
          .post("/mcp")
          .set("Host", contentHost)
          .send({})
      ).status,
    ).toBe(404);
    expect(
      (await request(application.app).get("/a/example").set("Host", adminHost))
        .status,
    ).toBe(404);
    expect(
      (await request(application.app).get("/healthz").set("Host", adminHost))
        .status,
    ).toBe(200);
    expect(
      (await request(application.app).get("/healthz").set("Host", contentHost))
        .status,
    ).toBe(200);
  });

  it("sets separate production host-only secure cookies", async () => {
    const secureDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "artifact-secure-cookies-"),
    );
    const secureConfig: AppConfig = {
      port: 443,
      dataDirectory: secureDirectory,
      adminOrigin: new URL("https://admin.example.test"),
      contentOrigin: new URL("https://content.example.test"),
      adminPassword: "secure-password",
      mcpBearerToken: "secure-mcp-token",
      encryptionKey: Buffer.alloc(32, 4),
      uploadLimitBytes: 1024 * 1024,
      storageLimitBytes: 4 * 1024 * 1024,
      sessionTtlSeconds: 3600,
      shareSessionTtlSeconds: 3600,
      cookieSecure: true,
      trustProxy: false,
    };
    const secureApplication = await createApplication(secureConfig);
    try {
      const login = await request(secureApplication.app)
        .post("/api/login")
        .set("Host", "admin.example.test")
        .set("Origin", "https://admin.example.test")
        .send({ password: "secure-password" });
      expect(login.status).toBe(200);
      const adminCookie = login.headers["set-cookie"]?.[0] as string;
      expect(adminCookie).toMatch(/^__Host-admin=/);
      expect(adminCookie).toContain("Path=/");
      expect(adminCookie).toContain("HttpOnly");
      expect(adminCookie).toContain("Secure");
      expect(adminCookie).toContain("SameSite=Strict");
      expect(adminCookie).not.toMatch(/Domain=/i);

      const artifact = await secureApplication.artifacts.createArtifact({
        title: "Secure share",
        slug: "secure-share",
        file: {
          originalName: "secure.html",
          contents: Buffer.from("<p>secure</p>"),
        },
      });
      const share = secureApplication.sharing.enableShare(artifact.id, false);
      const shareToken = new URLSearchParams(
        new URL(share.url).hash.slice(1),
      ).get("t");
      const exchange = await request(secureApplication.app)
        .post("/a/secure-share/session")
        .set("Host", "content.example.test")
        .set("Origin", "https://content.example.test")
        .send({ token: shareToken });
      expect(exchange.status).toBe(204);
      const contentCookie = exchange.headers["set-cookie"]?.[0] as string;
      expect(contentCookie).toMatch(/^__Host-content=/);
      expect(contentCookie).toContain("Path=/");
      expect(contentCookie).toContain("HttpOnly");
      expect(contentCookie).toContain("Secure");
      expect(contentCookie).toContain("SameSite=Strict");
      expect(contentCookie).not.toMatch(/Domain=/i);

      const adminCookieOnContent = await request(secureApplication.app)
        .get("/a/secure-share/meta")
        .set("Host", "content.example.test")
        .set("Cookie", adminCookie.split(";", 1)[0]);
      expect(adminCookieOnContent.status).toBe(404);
    } finally {
      await secureApplication.close();
      await fs.rm(secureDirectory, { recursive: true, force: true });
    }
  });

  it("accepts configured HTTPS and matching HTTP origins when secure cookies are disabled", async () => {
    const mixedDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "bibliotheca-mixed-origins-"),
    );
    const mixedConfig: AppConfig = {
      port: 3000,
      dataDirectory: mixedDirectory,
      adminOrigin: new URL("https://admin.example.test"),
      contentOrigin: new URL("https://content.example.test"),
      adminPassword: "mixed-password",
      mcpBearerToken: "mixed-mcp-token",
      encryptionKey: Buffer.alloc(32, 5),
      uploadLimitBytes: 1024 * 1024,
      storageLimitBytes: 4 * 1024 * 1024,
      sessionTtlSeconds: 3600,
      shareSessionTtlSeconds: 3600,
      cookieSecure: false,
      trustProxy: false,
    };
    const mixedApplication = await createApplication(mixedConfig);
    try {
      for (const origin of [
        "https://admin.example.test",
        "http://admin.example.test",
      ]) {
        const login = await request(mixedApplication.app)
          .post("/api/login")
          .set("Host", "admin.example.test")
          .set("Origin", origin)
          .send({ password: "mixed-password" });
        expect(login.status).toBe(200);
        const cookie = login.headers["set-cookie"]?.[0] as string;
        expect(cookie).toMatch(/^bibliotheca_admin=/);
        expect(cookie).not.toContain("Secure");
      }

      const denied = await request(mixedApplication.app)
        .post("/api/login")
        .set("Host", "admin.example.test")
        .set("Origin", "http://attacker.example.test")
        .send({ password: "mixed-password" });
      expect(denied.status).toBe(403);

      const adminPage = await request(mixedApplication.app)
        .get("/")
        .set("Host", "admin.example.test");
      expect(adminPage.headers["content-security-policy"]).toContain(
        "frame-src https://content.example.test http://content.example.test",
      );
    } finally {
      await mixedApplication.close();
      await fs.rm(mixedDirectory, { recursive: true, force: true });
    }
  });

  it("requires exact Origin and CSRF validation for browser writes", async () => {
    const noOrigin = await request(application.app)
      .post("/api/login")
      .set("Host", adminHost)
      .send({ password: "correct-password" });
    expect(noOrigin.status).toBe(403);

    const missingCsrf = await admin
      .post("/api/folders")
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .send({ name: "Denied" });
    expect(missingCsrf.status).toBe(403);

    const wrongOrigin = await admin
      .post("/api/folders")
      .set("Host", adminHost)
      .set("Origin", contentOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ name: "Denied" });
    expect(wrongOrigin.status).toBe(403);

    const multipleFiles = await admin
      .post("/api/artifacts")
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .field("title", "Multiple")
      .field("slug", "multiple")
      .attach("file", Buffer.from("<p>one</p>"), "one.html")
      .attach("file", Buffer.from("<p>two</p>"), "two.html");
    expect(multipleFiles.status).toBe(400);
  });

  it("rate-limits repeated login attempts", async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await request(application.app)
        .post("/api/login")
        .set("Host", adminHost)
        .set("Origin", adminOrigin)
        .send({ password: "wrong-password" });
      expect(response.status).toBe(401);
    }
    const limited = await request(application.app)
      .post("/api/login")
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .send({ password: "wrong-password" });
    expect(limited.status).toBe(429);
    expect(limited.headers["retry-after"]).toBeTruthy();
  });

  it("uses one-time grants and a standalone sandbox shell for owner previews", async () => {
    const artifact = await createHtml("Owner preview", "owner-preview");
    const comment = await admin
      .post(`/api/artifacts/${artifact.id}/comments`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ body: "Visible in preview sidebar" });
    expect(comment.status).toBe(201);
    const grantResponse = await admin
      .post(`/api/artifacts/${artifact.id}/preview-grant`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken);
    expect(grantResponse.status).toBe(201);
    const previewUrl = new URL(grantResponse.body.url as string);
    const previewGrant = new URLSearchParams(previewUrl.hash.slice(1)).get(
      "preview",
    );
    const exchange = await request(application.app)
      .post(`${previewUrl.pathname}/session`)
      .set("Host", contentHost)
      .set("Origin", contentOrigin)
      .send({ previewGrant });
    expect(exchange.status).toBe(200);
    expect(exchange.headers["set-cookie"]).toBeTruthy();
    const ownerCookie = String(exchange.headers["set-cookie"]?.[0]).split(
      ";",
    )[0];
    const refreshedOwnerView = await request(application.app)
      .get(`${previewUrl.pathname}/meta`)
      .set("Host", contentHost)
      .set("Cookie", ownerCookie);
    expect(refreshedOwnerView.status).toBe(200);
    expect(exchange.body.artifact.title).toBe("Owner preview");
    expect(exchange.body.comments).toHaveLength(1);
    expect(exchange.body.comments[0].body).toBe("Visible in preview sidebar");
    expect(exchange.body.previewGrants.embedded).toBeTruthy();
    expect(exchange.body.previewGrants.direct).toBeTruthy();
    expect(exchange.body.previewGrants.annotation).toBeTruthy();

    const annotation = await request(application.app)
      .post(`${previewUrl.pathname}/owner-annotations`)
      .set("Host", contentHost)
      .set("Origin", contentOrigin)
      .send({
        grant: exchange.body.previewGrants.annotation,
        body: "Owner annotation",
        annotation: {
          quote: "Run",
          prefix: "",
          suffix: " control",
        },
      });
    expect(annotation.status).toBe(201);
    expect(annotation.body.comment.annotation).toMatchObject({
      quote: "Run",
      prefix: "",
      suffix: " control",
      detached: false,
    });

    const directExchange = await request(application.app)
      .post(`${previewUrl.pathname}/session`)
      .set("Host", contentHost)
      .set("Origin", contentOrigin)
      .send({ previewGrant: exchange.body.previewGrants.direct });
    expect(directExchange.status).toBe(200);
    expect(directExchange.headers["set-cookie"]).toBeTruthy();
    expect(directExchange.body.artifact.title).toBe("Owner preview");
    expect(
      directExchange.body.comments.some(
        (item: { body: string }) => item.body === "Owner annotation",
      ),
    ).toBe(true);
    expect(directExchange.body.previewGrants.embedded).toBeTruthy();

    const reusedDirect = await request(application.app)
      .post(`${previewUrl.pathname}/session`)
      .set("Host", contentHost)
      .set("Origin", contentOrigin)
      .send({ previewGrant: exchange.body.previewGrants.direct });
    expect(reusedDirect.status).toBe(404);

    const rejectedTopLevelRender = await request(application.app)
      .post(`${previewUrl.pathname}/preview-content`)
      .set("Host", contentHost)
      .set("Origin", "null")
      .set("Sec-Fetch-Dest", "document")
      .type("form")
      .send({ grant: directExchange.body.previewGrants.embedded });
    expect(rejectedTopLevelRender.status).toBe(400);
    expect(rejectedTopLevelRender.body.error.code).toBe(
      "invalid_preview_target",
    );

    const directFrameRender = await request(application.app)
      .post(`${previewUrl.pathname}/preview-content`)
      .set("Host", contentHost)
      .set("Origin", "null")
      .set("Sec-Fetch-Dest", "iframe")
      .type("form")
      .send({ grant: directExchange.body.previewGrants.embedded });
    expect(directFrameRender.status).toBe(200);
    expect(directFrameRender.text).toContain("Run");
    expect(directFrameRender.headers["content-security-policy"]).toContain(
      "sandbox allow-scripts",
    );
    expect(directFrameRender.headers["content-security-policy"]).not.toContain(
      "allow-modals",
    );
    expect(directFrameRender.headers["connection-allowlist"]).toBe("()");
    expect(directFrameRender.text).not.toContain(
      directExchange.body.previewGrants.embedded as string,
    );
    expect(directFrameRender.text).not.toContain(
      directExchange.body.previewGrants.annotation as string,
    );

    const render = await request(application.app)
      .post(`${previewUrl.pathname}/preview-content`)
      .set("Host", contentHost)
      .set("Origin", "null")
      .set("Sec-Fetch-Dest", "iframe")
      .type("form")
      .send({ grant: exchange.body.previewGrants.embedded });
    expect(render.status).toBe(200);
    expect(render.text).toContain("Run");
    expect(render.headers["content-security-policy"]).toContain(
      "sandbox allow-scripts",
    );
    expect(render.headers["content-security-policy"]).not.toContain(
      "allow-modals",
    );
    expect(render.text).not.toContain(
      exchange.body.previewGrants.embedded as string,
    );

    const reused = await request(application.app)
      .post(`${previewUrl.pathname}/preview-content`)
      .set("Host", contentHost)
      .set("Origin", "null")
      .set("Sec-Fetch-Dest", "iframe")
      .type("form")
      .send({ grant: exchange.body.previewGrants.embedded });
    expect(reused.status).toBe(404);

    const replacement = await admin
      .post(`/api/artifacts/${artifact.id}/replace`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .attach("file", Buffer.from("# Replaced preview"), {
        filename: "replacement.md",
        contentType: "text/markdown",
      });
    expect(replacement.status).toBe(200);
    const details = await admin
      .get(`/api/artifacts/${artifact.id}`)
      .set("Host", adminHost);
    const storedAnnotation = details.body.comments.find(
      (item: { body: string }) => item.body === "Owner annotation",
    );
    expect(storedAnnotation.annotation.detached).toBe(true);
  });

  it("uses token fragments, denies bare slugs, preserves links on replacement, and revokes active sessions", async () => {
    const artifact = await createHtml();
    expect(artifact.shared).toBe(false);
    const share = await enableShare(artifact.id, false);
    expect(share.url).toMatch(
      /^http:\/\/content\.localhost:3000\/a\/interactive-chart#t=/,
    );
    expect(share.url).not.toContain("?t=");

    const fresh = request.agent(application.app);
    const shell = await fresh
      .get("/a/interactive-chart")
      .set("Host", contentHost);
    expect(shell.status).toBe(200);
    expect(shell.text).not.toContain("Interactive chart");
    expect(
      (await fresh.get("/a/interactive-chart/meta").set("Host", contentHost))
        .status,
    ).toBe(404);

    const { content, path: sharePath } = await exchangeShare(share.url);
    const meta = await content
      .get(`${sharePath}/meta`)
      .set("Host", contentHost);
    expect(meta.status).toBe(200);
    expect(meta.body.artifact.title).toBe("Interactive chart");

    const rejectedRawDocument = await content
      .get(`${sharePath}/content`)
      .set("Host", contentHost)
      .set("Sec-Fetch-Dest", "document");
    expect(rejectedRawDocument.status).toBe(302);
    expect(rejectedRawDocument.headers.location).toBe(sharePath);

    const raw = await content
      .get(`${sharePath}/content`)
      .set("Host", contentHost)
      .set("Sec-Fetch-Dest", "iframe");
    expect(raw.status).toBe(200);
    expect(raw.headers["referrer-policy"]).toBe("no-referrer");
    expect(raw.headers["x-content-type-options"]).toBe("nosniff");
    expect(raw.headers["content-security-policy"]).toContain(
      "sandbox allow-scripts",
    );
    expect(raw.headers["connection-allowlist"]).toBe("()");
    expect(raw.headers["content-security-policy"]).toContain(
      "connect-src 'none'",
    );
    expect(raw.headers["content-security-policy"]).toContain(
      "form-action 'none'",
    );
    expect(raw.headers["content-security-policy"]).toContain(
      "frame-src 'none'",
    );
    expect(raw.headers["content-security-policy"]).not.toContain(
      "allow-same-origin",
    );

    const replacement = await admin
      .post(`/api/artifacts/${artifact.id}/replace`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .attach("file", Buffer.from("<p>Replacement content</p>"), {
        filename: "replacement.html",
        contentType: "text/html",
      });
    expect(replacement.status).toBe(200);
    expect(
      (
        await content
          .get(`${sharePath}/content`)
          .set("Host", contentHost)
          .set("Sec-Fetch-Dest", "iframe")
      ).text,
    ).toContain("Replacement content");

    const stable = await admin
      .patch(`/api/artifacts/${artifact.id}/share`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ commentsEnabled: false });
    expect(stable.body.share.url).toBe(share.url);

    expect(
      (
        await admin
          .delete(`/api/artifacts/${artifact.id}/share`)
          .set("Host", adminHost)
          .set("Origin", adminOrigin)
          .set("X-CSRF-Token", csrfToken)
      ).status,
    ).toBe(204);
    expect(
      (await content.get(`${sharePath}/meta`).set("Host", contentHost)).status,
    ).toBe(404);
    const oldToken = new URLSearchParams(new URL(share.url).hash.slice(1)).get(
      "t",
    );
    const oldLinkExchange = await request(application.app)
      .post(`${sharePath}/session`)
      .set("Host", contentHost)
      .set("Origin", contentOrigin)
      .send({ token: oldToken });
    expect(oldLinkExchange.status).toBe(404);
  });

  it("keeps comments on the artifact, checks guest permissions on every write, and survives replacement", async () => {
    const artifact = await createHtml("Commented", "commented");
    const share = await enableShare(artifact.id, false);
    const {
      content,
      path: sharePath,
      csrfToken: contentCsrf,
    } = await exchangeShare(share.url);

    const denied = await content
      .post(`${sharePath}/comments`)
      .set("Host", contentHost)
      .set("Origin", contentOrigin)
      .set("X-CSRF-Token", contentCsrf)
      .send({ displayName: "Guest", body: "Denied" });
    expect(denied.status).toBe(403);

    const updatedShare = await admin
      .patch(`/api/artifacts/${artifact.id}/share`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ commentsEnabled: true });
    expect(updatedShare.status).toBe(200);
    expect(updatedShare.body.share.url).toBe(share.url);

    const guest = await content
      .post(`${sharePath}/comments`)
      .set("Host", contentHost)
      .set("Origin", contentOrigin)
      .set("X-CSRF-Token", contentCsrf)
      .send({ displayName: "Guest", body: "Guest comment" });
    expect(guest.status).toBe(201);
    expect(guest.body.comment.authorType).toBe("guest");

    const owner = await admin
      .post(`/api/artifacts/${artifact.id}/comments`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ body: "Owner comment" });
    expect(owner.status).toBe(201);

    await admin
      .post(`/api/artifacts/${artifact.id}/replace`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .attach("file", Buffer.from("# Replaced"), {
        filename: "replaced.md",
        contentType: "text/markdown",
      });

    const meta = await content
      .get(`${sharePath}/meta`)
      .set("Host", contentHost);
    expect(
      meta.body.comments.map((comment: { body: string }) => comment.body),
    ).toEqual(["Guest comment", "Owner comment"]);

    await admin
      .delete(`/api/artifacts/${artifact.id}/share`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken);
    const revoked = await content
      .post(`${sharePath}/comments`)
      .set("Host", contentHost)
      .set("Origin", contentOrigin)
      .set("X-CSRF-Token", contentCsrf)
      .send({ displayName: "Guest", body: "Revoked" });
    expect(revoked.status).toBe(404);
  });

  it("renders Markdown without raw HTML and forces PDF to download", async () => {
    const markdown = await createHtml("Temporary", "temporary");
    await admin
      .post(`/api/artifacts/${markdown.id}/replace`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .attach(
        "file",
        Buffer.from(
          "# Heading\n<script>window.compromised=true</script>\n[external](https://example.com)",
        ),
        { filename: "safe.md", contentType: "text/markdown" },
      );
    const share = await enableShare(markdown.id, false);
    const { content, path: sharePath } = await exchangeShare(share.url);
    const rendered = await content
      .get(`${sharePath}/content`)
      .set("Host", contentHost)
      .set("Sec-Fetch-Dest", "iframe");
    expect(rendered.text).toContain("&lt;script&gt;");
    expect(rendered.text).not.toContain("<script>window.compromised");
    expect(rendered.text).not.toContain('href="https://example.com"');
    expect(rendered.headers["content-security-policy"]).toContain(
      "sandbox allow-scripts",
    );
    expect(rendered.text).toContain("bibliotheca:selection");

    const pdfUpload = await admin
      .post("/api/artifacts")
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .field("title", "Download only PDF")
      .field("slug", "download-only-pdf")
      .attach("file", Buffer.from("%PDF-1.4\n%%EOF\n"), {
        filename: "document.pdf",
        contentType: "application/pdf",
      });
    expect(pdfUpload.status).toBe(201);
    const pdfShare = await enableShare(pdfUpload.body.artifact.id, false);
    const pdfContent = await exchangeShare(pdfShare.url);
    const pdfResponse = await pdfContent.content
      .get(`${pdfContent.path}/content`)
      .set("Host", contentHost)
      .set("Sec-Fetch-Dest", "iframe");
    expect(pdfResponse.status).toBe(200);
    expect(pdfResponse.headers["content-type"]).toMatch(/^application\/pdf/);
    expect(pdfResponse.headers["content-disposition"]).toContain("attachment");
  });

  it("rate-limits guest comments by content session", async () => {
    const artifact = await createHtml("Rate limited", "rate-limited");
    const share = await enableShare(artifact.id, true);
    const {
      content,
      path: sharePath,
      csrfToken: contentCsrf,
    } = await exchangeShare(share.url);
    const missingCsrf = await content
      .post(`${sharePath}/comments`)
      .set("Host", contentHost)
      .set("Origin", contentOrigin)
      .send({ displayName: "Guest", body: "Missing CSRF" });
    expect(missingCsrf.status).toBe(403);
    expect(missingCsrf.body.error.code).toBe("invalid_csrf");
    for (let index = 0; index < 6; index += 1) {
      const response = await content
        .post(`${sharePath}/comments`)
        .set("Host", contentHost)
        .set("Origin", contentOrigin)
        .set("X-CSRF-Token", contentCsrf)
        .send({ displayName: "Guest", body: `Comment ${index}` });
      expect(response.status).toBe(201);
    }
    const limited = await content
      .post(`${sharePath}/comments`)
      .set("Host", contentHost)
      .set("Origin", contentOrigin)
      .set("X-CSRF-Token", contentCsrf)
      .send({ displayName: "Guest", body: "One too many" });
    expect(limited.status).toBe(429);
    expect(limited.headers["retry-after"]).toBeTruthy();
  });

  it("updates folder-filtered search and replacement text without changing URL or comments", async () => {
    async function createFolder(name: string) {
      const response = await admin
        .post("/api/folders")
        .set("Host", adminHost)
        .set("Origin", adminOrigin)
        .set("X-CSRF-Token", csrfToken)
        .send({ name });
      expect(response.status).toBe(201);
      return response.body.folder as { id: string };
    }
    const firstFolder = await createFolder("First");
    const secondFolder = await createFolder("Second");
    const upload = await admin
      .post("/api/artifacts")
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .field("title", "Searchable report")
      .field("slug", "searchable-report")
      .field("folderId", firstFolder.id)
      .attach("file", Buffer.from("# Report\nOriginal nebula phrase"), {
        filename: "report.md",
        contentType: "text/markdown",
      });
    expect(upload.status).toBe(201);
    const artifact = upload.body.artifact as { id: string };
    const share = await enableShare(artifact.id, false);
    await admin
      .post(`/api/artifacts/${artifact.id}/comments`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ body: "Persistent comment" });

    const firstResults = await admin
      .get(`/api/artifacts?search=nebula&folder=${firstFolder.id}`)
      .set("Host", adminHost);
    expect(firstResults.body.artifacts).toHaveLength(1);

    await admin
      .patch(`/api/artifacts/${artifact.id}`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ folderId: secondFolder.id });
    expect(
      (
        await admin
          .get(`/api/artifacts?search=nebula&folder=${firstFolder.id}`)
          .set("Host", adminHost)
      ).body.artifacts,
    ).toHaveLength(0);
    expect(
      (
        await admin
          .get(`/api/artifacts?search=nebula&folder=${secondFolder.id}`)
          .set("Host", adminHost)
      ).body.artifacts,
    ).toHaveLength(1);

    await admin
      .post(`/api/artifacts/${artifact.id}/replace`)
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .attach("file", Buffer.from("# Report\nReplacement quasar phrase"), {
        filename: "report.md",
        contentType: "text/markdown",
      });
    expect(
      (await admin.get("/api/artifacts?search=nebula").set("Host", adminHost))
        .body.artifacts,
    ).toHaveLength(0);
    expect(
      (await admin.get("/api/artifacts?search=quasar").set("Host", adminHost))
        .body.artifacts,
    ).toHaveLength(1);

    const detail = await admin
      .get(`/api/artifacts/${artifact.id}`)
      .set("Host", adminHost);
    expect(detail.body.share.url).toBe(share.url);
    expect(
      detail.body.comments.map((item: { body: string }) => item.body),
    ).toEqual(["Persistent comment"]);
  });
});

describe("owner settings", () => {
  it("authenticates before parsing protected JSON", async () => {
    for (const route of ["/mcp", "/api/tokens", "/uploads/anything"]) {
      const client = request(application.app);
      const response = await (
        route.startsWith("/uploads") ? client.put(route) : client.post(route)
      )
        .set("Host", adminHost)
        .type("json")
        .send("{");
      expect(response.status).toBe(401);
    }
  });
  it("issues a token once, revokes it independently and invalidates sessions on password change", async () => {
    const headers = {
      Host: adminHost,
      Origin: adminOrigin,
      "X-CSRF-Token": csrfToken,
    };
    const issued = await admin
      .post("/api/tokens")
      .set(headers)
      .send({ name: "Desktop" })
      .expect(201);
    const header = "Bearer " + issued.body.bearerToken;
    expect(application.sessions.authenticateBearer(header)).toBeTruthy();
    const tokens = await admin
      .get("/api/mcp-configuration")
      .set("Host", adminHost)
      .expect(200);
    expect(tokens.body.tokens).toHaveLength(2);
    expect(tokens.text).not.toContain(issued.body.bearerToken);
    expect(tokens.text).not.toContain("valid-mcp-token");
    await admin
      .delete("/api/tokens/" + issued.body.id)
      .set(headers)
      .expect(204);
    expect(application.sessions.authenticateBearer(header)).toBeNull();
    expect(
      application.sessions.authenticateBearer("Bearer valid-mcp-token"),
    ).toBeTruthy();
    await admin
      .post("/api/password")
      .set(headers)
      .send({ current: "incorrect", password: "new-test-password" })
      .expect(403);
    await admin
      .post("/api/password")
      .set(headers)
      .send({ current: "correct-password", password: "new-test-password" })
      .expect(204);
    await admin.get("/api/session").set("Host", adminHost).expect(401);
    expect(application.sessions.verifyPassword("correct-password")).toBe(false);
    expect(application.sessions.verifyPassword("new-test-password")).toBe(true);
  });
});
