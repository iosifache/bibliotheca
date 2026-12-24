import { it, expect } from "vitest";
import request from "supertest";
import {
  setupApplication,
  adminHost,
  contentHost,
  adminOrigin,
  contentOrigin,
} from "./fixtures.js";
it("uses token fragments, denies bare slugs, preserves links on replacement, and revokes active sessions", async () => {
  const {
    application,
    admin,
    csrfToken,
    createHtml,
    enableShare,
    exchangeShare,
  } = await setupApplication();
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
  const meta = await content.get(`${sharePath}/meta`).set("Host", contentHost);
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
  expect(raw.headers["content-security-policy"]).toContain("frame-src 'none'");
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
