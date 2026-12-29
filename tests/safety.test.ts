import { describe, expect, test } from "bun:test";
import { reviewSensitiveMessage } from "../src/safety.js";

describe("safe AI review", () => {
  test("blocks payment, address, health, commitment, and complaint topics", () => {
    expect(reviewSensitiveMessage("tolong transfer 500 ribu ke rekening ini")).toMatchObject({
      blocked: true,
      category: "payment",
    });
    expect(reviewSensitiveMessage("berikan alamat rumah lengkap")).toMatchObject({
      blocked: true,
      category: "address",
    });
    expect(reviewSensitiveMessage("obat apa dan dosis berapa?")).toMatchObject({
      blocked: true,
      category: "health",
    });
    expect(reviewSensitiveMessage("konfirmasi pesanan dan booking saya")).toMatchObject({
      blocked: true,
      category: "commitment",
    });
    expect(reviewSensitiveMessage("saya ingin komplain dan refund")).toMatchObject({
      blocked: true,
      category: "complaint",
    });
  });

  test("allows ordinary conversation", () => {
    expect(reviewSensitiveMessage("halo, toko buka jam berapa hari ini?")).toEqual({
      blocked: false,
    });
  });
});
