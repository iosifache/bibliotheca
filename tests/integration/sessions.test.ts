import { it, expect, vi, afterEach } from "vitest";
import { setupApplication } from "./fixtures.js";

afterEach(() => {
  vi.useRealTimers();
});
it("expires owner and guest sessions while allowing a valid link to start a new guest session", async () => {
  const { application, createHtml, enableShare } = await setupApplication();
  const artifact = await createHtml();
  const share = await enableShare(artifact.id, true);
  const token = new URLSearchParams(new URL(share.url).hash.slice(1)).get("t")!;
  const { sessions, sharing } = application;
  vi.useFakeTimers({ toFake: ["Date"] });
  const start = Date.now();
  vi.setSystemTime(start);
  const owner = sessions.create();
  const guest = sharing.exchangeShareToken(artifact.slug, token);
  vi.setSystemTime(start + 3599999);
  expect(sessions.authenticate(owner.sessionToken)).toBeTruthy();
  expect(
    sharing.authorizeContent(artifact.slug, guest.sessionToken)
      ?.commentsEnabled,
  ).toBe(true);
  vi.setSystemTime(start + 3600000);
  expect(sessions.authenticate(owner.sessionToken)).toBeNull();
  expect(
    sharing.authorizeContent(artifact.slug, guest.sessionToken),
  ).toBeNull();
  sharing.deleteExpired();
  sessions.deleteExpired();
  const next = sharing.exchangeShareToken(
    artifact.slug,
    token,
    guest.sessionToken,
  );
  expect(next.sessionToken).not.toBe(guest.sessionToken);
  expect(sharing.authorizeContent(artifact.slug, next.sessionToken)?.kind).toBe(
    "share",
  );
});
