import { describe, expect, test } from "bun:test";
import { passwordStrength } from "../src/auth-service.js";

describe("password strength", () => {
  test("accepts a password that satisfies every rule", () => {
    expect(passwordStrength("WabotAman2026!")).toEqual({
      length: true,
      uppercase: true,
      lowercase: true,
      number: true,
      symbol: true,
    });
  });

  test("rejects missing required character classes", () => {
    expect(passwordStrength("passwordpendek")).toEqual({
      length: true,
      uppercase: false,
      lowercase: true,
      number: false,
      symbol: false,
    });
  });
});
