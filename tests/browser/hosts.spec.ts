import { test, expect } from "./fixtures";
test("content host does not expose admin or MCP routes", async ({
  request,
  baseURL,
}) => {
  const content = baseURL!.replace("admin.", "content.");
  const admin = await request.get(content + "/api/session");
  expect(admin.status()).toBe(404);
  const mcp = await request.post(content + "/mcp", {
    data: {},
  });
  expect(mcp.status()).toBe(404);
  const unknown = await request.get(
    baseURL!.replace("admin.", "unknown.") + "/healthz",
  );
  expect(unknown.status()).toBe(421);
});
