import { it, expect } from "vitest";
import { setupApplication, adminHost, adminOrigin } from "./fixtures.js";
it("updates folder-filtered search and replacement text without changing URL or comments", async () => {
  const { admin, csrfToken, enableShare } = await setupApplication();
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
it("enforces sibling uniqueness, rejects cycles and keeps paths stable across failed moves", async () => {
  const { application } = await setupApplication();
  const repo = application.artifacts;
  const a = repo.mkdir("/A");
  const b = repo.mkdir("/B");
  const child = repo.mkdir("/A/Docs");
  repo.mkdir("/B/Docs");
  expect(() => repo.mkdir("/A/docs")).toThrow(/already exists/);
  expect(() => repo.mkdir("/A/..")).toThrow();
  expect(() => repo.mkdir("/A//oops")).toThrow();
  expect(() => repo.renameFolder(a.id, undefined, child.id)).toThrow(/itself/);
  expect(() => repo.renameFolder(child.id, undefined, b.id)).toThrow(
    /already exists/,
  );
  expect(() => repo.deleteFolder(a.id)).toThrow(/subfolders/);
  expect(repo.folderId("/A/Docs")).toBe(child.id);
});
