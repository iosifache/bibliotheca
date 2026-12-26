import { it, expect } from "vitest";
import request from "supertest";
import { setupApplication, adminHost, adminOrigin } from "./fixtures.js";
it("rate-limits repeated login attempts", async () => {
  const { application } = await setupApplication();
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

it("authenticates before parsing protected JSON", async () => {
  const { application } = await setupApplication();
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
  const { application, admin, csrfToken } = await setupApplication();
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

it("rotates the write token on session refresh and invalidates the session on logout", async () => {
  const { admin, csrfToken } = await setupApplication();
  const session = () => admin.get("/api/session").set("Host", adminHost);
  const { body } = await session().expect(200);
  expect(body.csrfToken).not.toBe(csrfToken);
  const logout = (token: string) =>
    admin
      .post("/api/logout")
      .set({ Host: adminHost, Origin: adminOrigin, "X-CSRF-Token": token });
  await logout(csrfToken).expect(403);
  await logout(body.csrfToken).expect(204);
  await session().expect(401);
});

it("rejects malformed and oversized JSON without creating a folder", async () => {
  const { admin, csrfToken } = await setupApplication();
  const headers = {
    Host: adminHost,
    Origin: adminOrigin,
    "X-CSRF-Token": csrfToken,
  };
  const post = (json: string) =>
    admin.post("/api/folders").set(headers).type("json").send(json);
  await post("{").expect(400);
  await post(JSON.stringify({ name: "a".repeat(65536) })).expect(413);
  await admin.get("/api/folders").set(headers).expect(200, { folders: [] });
});
