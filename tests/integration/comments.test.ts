import { it, expect } from "vitest";
import {
  setupApplication,
  adminHost,
  contentHost,
  adminOrigin,
  contentOrigin,
} from "./fixtures.js";
it("keeps comments on the artifact, checks guest permissions on every write, and survives replacement", async () => {
  const { admin, csrfToken, createHtml, enableShare, exchangeShare } =
    await setupApplication();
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

  const meta = await content.get(`${sharePath}/meta`).set("Host", contentHost);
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

it("rate-limits guest comments by content session", async () => {
  const { createHtml, enableShare, exchangeShare } = await setupApplication();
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
