import { it, expect } from "vitest";
import request from "supertest";
import { setupApplication, adminHost, adminOrigin } from "./fixtures.js";
it("keeps history owner-only, checks CSRF on restore and accounts for all stored versions", async () => {
  const { application, admin, createHtml, csrfToken } =
    await setupApplication();
  const html = "<h1>Original</h1>";
  const artifact = await createHtml("Original", "original", html);
  const path = "/api/artifacts/" + artifact.id + "/revisions";
  for (const suffix of ["", "/1", "/1?preview=1"])
    await request(application.app)
      .get(path + suffix)
      .set("Host", adminHost)
      .expect(401);
  await admin
    .post(path + "/1/restore")
    .set("Host", adminHost)
    .set("Origin", adminOrigin)
    .expect(403);
  await admin
    .get(path + "/2")
    .set("Host", adminHost)
    .expect(404);
  const bytes = Buffer.from("# Updated");
  await application.artifacts.replaceArtifact(artifact.id, {
    originalName: "update.md",
    contents: bytes,
  });
  const original = await admin
    .get(path + "/1")
    .set("Host", adminHost)
    .expect(200);
  expect(original.headers["content-disposition"]).toContain("attachment");
  expect(original.body.length).toBe(Buffer.byteLength(html));
  await admin
    .post(path + "/1/restore")
    .set("Host", adminHost)
    .set("Origin", adminOrigin)
    .set("X-CSRF-Token", csrfToken)
    .expect(204);
  const { body } = await admin.get("/api/artifacts").set("Host", adminHost);
  expect(body.storage.used).toBe(2 * Buffer.byteLength(html) + bytes.length);
  expect(body.artifacts[0]).toMatchObject({
    revision: 3,
    fileType: "html",
    id: artifact.id,
  });
});
