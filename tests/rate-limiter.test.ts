import { describe, expect, test } from "bun:test";
import { RateLimiter } from "../src/rate-limiter.js";

describe("RateLimiter", () => {
  test("allows requests up to the limit and returns retry time", () => {
    let now = 1_000;
    const limiter = new RateLimiter(() => now);

    expect(limiter.consume("tenant", 2, 10_000)).toEqual({
      allowed: true,
      retryAfter: 0,
    });
    expect(limiter.consume("tenant", 2, 10_000).allowed).toBe(true);
    expect(limiter.consume("tenant", 2, 10_000)).toEqual({
      allowed: false,
      retryAfter: 10,
    });

    now += 10_000;
    expect(limiter.consume("tenant", 2, 10_000).allowed).toBe(true);
  });

  test("isolates identities and removes expired buckets", () => {
    let now = 0;
    const limiter = new RateLimiter(() => now);
    limiter.consume("a", 1, 1_000);
    limiter.consume("b", 1, 1_000);
    expect(limiter.consume("a", 1, 1_000).allowed).toBe(false);
    expect(limiter.consume("b", 1, 1_000).allowed).toBe(false);

    now = 1_001;
    limiter.cleanup();
    expect(limiter.consume("a", 1, 1_000).allowed).toBe(true);
  });
});
