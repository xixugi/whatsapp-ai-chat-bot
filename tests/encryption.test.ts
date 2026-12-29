import { describe, expect, test } from "bun:test";
import { TenantEncryption } from "../src/encryption.js";

describe("tenant encryption", () => {
  test("encrypts values with unique ciphertext and restores plaintext", () => {
    const encryption = new TenantEncryption("11".repeat(32));
    const first = encryption.encrypt("gemini-secret");
    const second = encryption.encrypt("gemini-secret");

    expect(first).not.toBe(second);
    expect(encryption.decrypt(first)).toBe("gemini-secret");
    expect(encryption.decrypt(second)).toBe("gemini-secret");
  });

  test("cannot decrypt with a different tenant master key", () => {
    const first = new TenantEncryption("11".repeat(32));
    const second = new TenantEncryption("22".repeat(32));
    const encrypted = first.encrypt("gemini-secret");

    expect(() => second.decrypt(encrypted)).toThrow();
  });
});
