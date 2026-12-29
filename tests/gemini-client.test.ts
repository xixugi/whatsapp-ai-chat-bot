import { describe, expect, test } from "bun:test";
import {
  buildGeminiContents,
  detectReplyLanguage,
} from "../src/gemini-client.js";
import type { ConversationMessage } from "../src/types.js";
import { ConversationTaskQueue, reconnectDelay } from "../src/tenant-worker.js";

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

describe("tenant worker reliability", () => {
  test("serializes tasks per conversation and runs a queued refresh", async () => {
    const queue = new ConversationTaskQueue();
    const order: string[] = [];
    let releaseFirst!: () => void;
    const firstBlocked = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = queue.run("chat-a", async () => {
      order.push("start-first");
      await firstBlocked;
      order.push("end-first");
    });
    await queue.run("chat-a", async () => {
      order.push("queued");
    });
    await queue.run("chat-b", async () => {
      order.push("other-chat");
    });

    expect(order).toEqual(["start-first", "other-chat"]);
    releaseFirst();
    await first;
    expect(order).toEqual(["start-first", "other-chat", "end-first", "queued"]);
  });

  test("uses exponential reconnect delay with a capped jittered value", () => {
    expect(reconnectDelay(1, 0)).toBe(2_250);
    expect(reconnectDelay(2, 0.5)).toBe(6_000);
    expect(reconnectDelay(20, 1)).toBe(375_000);
  });
});
