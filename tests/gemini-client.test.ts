import { describe, expect, test } from "bun:test";
import {
  buildGeminiContents,
  detectReplyLanguage,
} from "../src/gemini-client.js";
import type { ConversationMessage } from "../src/types.js";

describe("reply language detection", () => {
  test("detects current Indonesian informal messages", () => {
    expect(detectReplyLanguage("jadi gimana ko yg tadi?")).toBe("indonesian");
    expect(detectReplyLanguage("iya tadi aku juga kesel")).toBe("indonesian");
  });

  test("detects Javanese messages", () => {
    expect(detectReplyLanguage("lah jare meh cangkruk jir")).toBe("javanese");
    expect(detectReplyLanguage("piye kabare lur, kowe arep nandi?")).toBe("javanese");
  });

  test("detects mixed Javanese output for rewrite", () => {
    expect(
      detectReplyLanguage(
        "sori bro, sing duwe nomer iki isih durung iso dibales mergo repot",
      ),
    ).toBe("javanese");
  });
});

describe("Gemini conversation context", () => {
  test("maps the full conversation history to Gemini roles in order", () => {
    const messages: ConversationMessage[] = [
      { role: "contact", text: "Halo, siapanya ada?", timestamp: 1 },
      { role: "ai", text: "Halo, ada yang bisa dibantu?", timestamp: 2 },
      { role: "contact", text: "Toko buka sampai jam berapa?", timestamp: 3 },
      { role: "owner", text: "Sampai jam delapan.", timestamp: 4 },
      { role: "contact", text: "Oke, terima kasih.", timestamp: 5 },
    ];

    expect(buildGeminiContents(messages)).toEqual([
      { role: "user", parts: [{ text: "Halo, siapanya ada?" }] },
      { role: "model", parts: [{ text: "Halo, ada yang bisa dibantu?" }] },
      { role: "user", parts: [{ text: "Toko buka sampai jam berapa?" }] },
      { role: "model", parts: [{ text: "Sampai jam delapan." }] },
      { role: "user", parts: [{ text: "Oke, terima kasih." }] },
    ]);
  });

  test("merges consecutive messages with the same Gemini role", () => {
    const messages: ConversationMessage[] = [
      { role: "contact", text: "Pesan pertama", timestamp: 1 },
      { role: "contact", text: "Pesan kedua", timestamp: 2 },
      { role: "ai", text: "Balasan lama", timestamp: 3 },
      { role: "owner", text: "Balasan pemilik", timestamp: 4 },
    ];

    expect(buildGeminiContents(messages)).toEqual([
      {
        role: "user",
        parts: [{ text: "Pesan pertama\n\nPesan kedua" }],
      },
      {
        role: "model",
        parts: [{ text: "Balasan lama\n\nBalasan pemilik" }],
      },
    ]);
  });
});
