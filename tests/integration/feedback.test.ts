import { expect, it, vi, onTestFinished } from "vitest";
import {
  adminHost,
  adminOrigin,
  contentHost,
  setupApplication,
} from "./fixtures.js";

it("marks only the selected guest feedback on one artifact as read", async () => {
  const { application, createHtml, admin, csrfToken } =
    await setupApplication();
  const first = await createHtml("One", "one");
  const second = await createHtml("Two", "two");
  const { comments } = application;
  const earlier = comments.add(first.id, "guest", "Lee", "Question");
  comments.add(first.id, "owner", "Owner", "Answer");
  const unrelated = comments.add(second.id, "guest", "Jo", "Other question");
  const unread = async (id: string) => {
    const { body } = await admin
      .get("/api/artifacts/" + id)
      .set("Host", adminHost)
      .expect(200);
    return body.artifact.unread;
  };
  expect(await unread(first.id)).toBe(1);
  // A new comment arrives while the owner is reading the earlier one.
  comments.add(first.id, "guest", "Lee", "Follow-up");
  const mark = () =>
    admin
      .post("/api/artifacts/" + first.id + "/read")
      .set("Host", adminHost)
      .set("Origin", adminOrigin)
      .set("X-CSRF-Token", csrfToken)
      .send({ ids: [earlier.id, unrelated.id] });
  await mark().expect(204);
  await mark().expect(204);
  expect(await unread(first.id)).toBe(1);
  expect(await unread(second.id)).toBe(1);
});

it("removes a deleted comment from an active guest view and updates unread totals", async () => {
  const {
    application,
    createHtml,
    admin,
    csrfToken,
    enableShare,
    exchangeShare,
  } = await setupApplication();
  const { id } = await createHtml();
  const guest = await exchangeShare((await enableShare(id, true)).url);
  const { comments } = application;
  const comment = comments.add(id, "guest", "Lee", "Remove this");
  const reply = comments.add(id, "owner", "Owner", "Keep this");
  const remove = () =>
    admin
      .delete("/api/comments/" + comment.id)
      .set("Host", adminHost)
      .set("Origin", adminOrigin);
  await remove().expect(403);
  expect(comments.list(id)).toHaveLength(2);
  await remove().set("X-CSRF-Token", csrfToken).expect(204);
  const missing = await remove().set("X-CSRF-Token", csrfToken).expect(404);
  expect(missing.body.error.code).toBe("comment_not_found");
  const meta = await guest.content
    .get(guest.path + "/meta")
    .set("Host", contentHost)
    .expect(200);
  expect(meta.body.comments).toEqual([reply]);
  expect(application.artifacts.getArtifact(id)?.unread).toBe(0);
});

it("keeps annotations attached through metadata edits and detaches them on replacement", async () => {
  const { application, createHtml } = await setupApplication();
  const { id } = await createHtml("Example", "example", "<p>Field notes</p>");
  const { comments, artifacts } = application;
  vi.useFakeTimers({ toFake: ["Date"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime(Date.now() + 1000);
  const selection = { quote: "Field notes", prefix: "", suffix: "" };
  comments.add(id, "owner", "Owner", "Revise heading", selection);
  artifacts.updateArtifact(id, { title: "Renamed", slug: "renamed" });
  expect(comments.list(id)[0].annotation).toMatchObject({
    ...selection,
    detached: false,
  });
  await artifacts.replaceArtifact(id, {
    originalName: "report.md",
    contents: Buffer.from("# Final"),
  });
  expect(comments.list(id)[0].annotation).toMatchObject({
    ...selection,
    detached: true,
  });
});

it("rolls back a failed deletion without losing revisions, comments or guest access", async () => {
  const { application, createHtml, enableShare, exchangeShare } =
    await setupApplication();
  const { id } = await createHtml("Example", "example", "<p>Initial</p>");
  const { artifacts, database, comments } = application;
  const guest = await exchangeShare((await enableShare(id, true)).url);
  const comment = comments.add(id, "guest", "Lee", "Ready?");
  const contents = Buffer.from("# Final");
  await artifacts.replaceArtifact(id, { originalName: "report.md", contents });
  const used = artifacts.usedStorageBytes();
  database.exec(
    "CREATE TRIGGER reject_delete BEFORE DELETE ON artifacts BEGIN SELECT RAISE(ABORT, 'simulated delete failure'); END",
  );
  await expect(artifacts.deleteArtifact(id)).rejects.toThrow(
    "simulated delete failure",
  );
  expect(artifacts.usedStorageBytes()).toBe(used);
  expect(
    (await artifacts.readArtifactRevision(id, 1)).contents.toString(),
  ).toBe("<p>Initial</p>");
  expect((await artifacts.readArtifactRevision(id, 2)).contents).toEqual(
    contents,
  );
  const meta = () =>
    guest.content.get(guest.path + "/meta").set("Host", contentHost);
  expect((await meta().expect(200)).body.comments).toEqual([comment]);
  database.exec("DROP TRIGGER reject_delete");
  await artifacts.deleteArtifact(id);
  expect(artifacts.usedStorageBytes()).toBe(0);
  await meta().expect(404);
  expect(() => comments.list(id)).toThrow(
    expect.objectContaining({ code: "artifact_not_found" }),
  );
});
