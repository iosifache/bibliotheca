import { it, expect } from "vitest";
import request from "supertest";
import {
  setupApplication,
  adminHost,
  adminOrigin,
  contentHost,
} from "./fixtures.js";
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

it("previews each revision in its own format and leaves history untouched on empty replacement", async () => {
  const { admin, csrfToken, createHtml } = await setupApplication();
  const headers = {
    Host: adminHost,
    Origin: adminOrigin,
    "X-CSRF-Token": csrfToken,
  };
  const { id } = await createHtml("History", "history", "<p>Before</p>");
  const base = "/api/artifacts/" + id;
  await admin
    .post(base + "/replace")
    .set(headers)
    .attach("file", Buffer.from("# After"), "after.md")
    .expect(200);
  await admin
    .post(base + "/replace")
    .set(headers)
    .field("title", "Missing file")
    .expect(400);
  const history = await admin
    .get(base + "/revisions")
    .set(headers)
    .expect(200);
  expect(history.body).toMatchObject([
    { revision: 1, fileType: "html" },
    { revision: 2, fileType: "markdown" },
  ]);
  const preview = async (n: number) =>
    (
      await admin
        .get(base + "/revisions/" + n + "?preview=1")
        .set(headers)
        .expect(200)
    ).body.html;
  expect(await preview(1)).toBe("<p>Before</p>");
  expect(await preview(2)).toContain("<h1>After</h1>");
});

it("requires a clean Git snapshot, preserves it on restore and keeps it private", async () => {
  const { application, admin, csrfToken, enableShare, exchangeShare } =
    await setupApplication();
  const headers = {
    Host: adminHost,
    Origin: adminOrigin,
    "X-CSRF-Token": csrfToken,
  };
  const repository = "https://github.com/example/reports";
  const first = "a".repeat(40),
    second = "b".repeat(64);
  const publish = (url: string) =>
    admin
      .post("/api/artifacts")
      .set(headers)
      .field("title", "Report")
      .field("slug", "report")
      .field("repository", url);
  for (const bad of [
    "javascript:alert(1)",
    "https://user:pass@example.com/repo",
    "https://example.com/repo?token=abc",
    "https://example.com/repo#branch",
  ]) {
    await publish(bad)
      .field("commit", first)
      .field("dirty", "false")
      .attach("file", Buffer.from("hi"), "file.md")
      .expect(400);
  }
  await publish(repository)
    .attach("file", Buffer.from("hi"), "file.md")
    .expect(400);
  const {
    body: { artifact },
  } = await publish(repository + ".git")
    .field("commit", first)
    .field("dirty", "false")
    .attach("file", Buffer.from("hello"), "file.md")
    .expect(201);
  expect(artifact).toMatchObject({
    repository,
    source: { commit: first, dirty: false },
  });
  const base = "/api/artifacts/" + artifact.id;
  const replace = () => admin.post(base + "/replace").set(headers);
  const invalidFields: Record<string, string>[] = [
    { commit: first },
    { commit: first, dirty: "true" },
    { commit: "deadbeef", dirty: "false" },
    { commit: "0".repeat(40), dirty: "false" },
  ];
  for (const fields of invalidFields) {
    await replace()
      .field(fields)
      .attach("file", Buffer.from("bad"), "file.md")
      .expect(400);
  }
  expect(application.artifacts.listArtifactRevisions(artifact.id)).toHaveLength(
    1,
  );
  await replace()
    .field("commit", second)
    .field("dirty", "false")
    .attach("file", Buffer.from("second"), "file.md")
    .expect(200);
  await admin
    .post(base + "/revisions/1/restore")
    .set(headers)
    .expect(204);
  const history = await admin
    .get(base + "/revisions")
    .set(headers)
    .expect(200);
  expect(history.body).toMatchObject(
    [first, second, first].map((commit) => ({
      source: { commit, dirty: false },
    })),
  );
  const share = await enableShare(artifact.id, false);
  const { content, path } = await exchangeShare(share.url);
  const meta = await content
    .get(path + "/meta")
    .set("Host", contentHost)
    .expect(200);
  expect(meta.body.artifact).not.toHaveProperty("source");
  expect(meta.text).not.toContain(repository);
  const moved = "https://code.example.org/new/project";
  for (const url of [null, moved])
    await admin.patch(base).set(headers).send({ repository: url }).expect(409);
  await admin
    .patch(base)
    .set(headers)
    .send({ repository: moved, migrateRepository: true })
    .expect(200);
  expect(application.artifacts.getArtifact(artifact.id)).toMatchObject({
    repository: moved,
    source: { commit: first },
  });
});

it("links existing artifacts without assigning a commit to old files or accepting stale uploads", async () => {
  const { application, createHtml, admin, csrfToken } =
    await setupApplication();
  const { id } = await createHtml();
  const file = { originalName: "report.md", contents: Buffer.from("hello") };
  const repository = "https://example.org/team/project";
  application.artifacts.updateArtifact(id, { repository });
  expect(application.artifacts.getArtifact(id)?.source).toBeNull();
  await expect(
    application.artifacts.replaceArtifact(id, file),
  ).rejects.toMatchObject({ code: "commit_required" });
  await expect(
    application.artifacts.replaceArtifact(id, file, {
      source: { commit: "a".repeat(40), dirty: false },
      expectedRepository: "https://example.org/other",
    }),
  ).rejects.toMatchObject({ code: "repository_changed" });
  expect(application.artifacts.listArtifactRevisions(id)).toMatchObject([
    { revision: 1, source: null },
  ]);
  await application.artifacts.replaceArtifact(id, file, {
    source: { commit: "c".repeat(40), dirty: false },
  });
  await admin
    .post("/api/artifacts/" + id + "/revisions/1/restore")
    .set({ Host: adminHost, Origin: adminOrigin, "X-CSRF-Token": csrfToken })
    .expect(400);
  expect(application.artifacts.getArtifact(id)?.revision).toBe(2);
});
