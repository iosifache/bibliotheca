import { afterEach, expect, it, vi } from "vitest";
import { FixedWindowRateLimiter } from "../../src/server/auth.js";

afterEach(() => {
  vi.useRealTimers();
});
it("keeps callers independent and resets exactly at the window boundary", () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const limiter = new FixedWindowRateLimiter(2, 2500);
  expect(limiter.consume("a").allowed).toBe(true);
  expect(limiter.consume("a").allowed).toBe(true);
  expect(limiter.consume("a")).toEqual({
    allowed: false,
    retryAfterSeconds: 3,
  });
  vi.setSystemTime(2499);
  expect(limiter.consume("b").allowed).toBe(true);
  expect(limiter.consume("a")).toEqual({
    allowed: false,
    retryAfterSeconds: 1,
  });
  vi.setSystemTime(2500);
  expect(limiter.consume("a")).toEqual({ allowed: true, retryAfterSeconds: 0 });
});
