import { it, expect } from "vitest";
import { acceptedOrigins } from "../../src/server/http.js";
it("allows HTTP alongside HTTPS only when requested and retains the configured port", () => {
  const origin = new URL("https://files.example.test:8443");
  expect(acceptedOrigins(origin, false)).toEqual([origin.origin]);
  expect(acceptedOrigins(origin, true)).toEqual([
    origin.origin,
    "http://files.example.test:8443",
  ]);
  expect(origin.protocol).toBe("https:");
});
it("keeps a loopback HTTP origin unchanged", () => {
  expect(acceptedOrigins(new URL("http://localhost:3000"), true)).toEqual([
    "http://localhost:3000",
  ]);
});
