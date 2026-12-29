import { describe, expect, test } from "bun:test";
import {
  buildGeminiContents,
  detectReplyLanguage,
} from "../src/gemini-client.js";
import type { ConversationMessage } from "../src/types.js";
import {
  buildAwayInstruction,
  buildTenantPrompt,
  ConversationTaskQueue,
  reconnectDelay,
} from "../src/tenant-worker.js";
import { activityToLog, pageCount } from "../web/lib/activity.js";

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

  test("keeps only the latest queued task and recovers after failure", async () => {
    const queue = new ConversationTaskQueue();
    const order: string[] = [];
    let releaseFirst!: () => void;
    const blocked = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = queue.run("chat-a", async () => {
      await blocked;
      order.push("failed");
      throw new Error("temporary failure");
    });
    await queue.run("chat-a", async () => {
      order.push("stale");
    });
    await queue.run("chat-a", async () => {
      order.push("latest");
    });
    releaseFirst();

    await expect(first).rejects.toThrow("temporary failure");
    expect(order).toEqual(["failed", "latest"]);

    await queue.run("chat-a", async () => {
      order.push("recovered");
    });
    expect(order).toEqual(["failed", "latest", "recovered"]);
  });
});

describe("dashboard helpers", () => {
  test("maps worker failures to error activity without exposing metadata", () => {
    expect(
      activityToLog({
        id: "activity-1",
        action: "ai_reply_failed",
        metadata: { error: "sensitive provider detail" },
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
    ).toMatchObject({
      id: "activity-1",
      event: "ai_reply_failed",
      status: "error",
    });
  });

  describe("AFK prompt context", () => {
    test("does not invent an away reason when context is empty", () => {
      const instruction = buildAwayInstruction(" ");
      expect(instruction).toContain("Jangan mengarang lokasi");
    });

    test("keeps persona, AFK context, and knowledge in separate sections", () => {
      const prompt = buildTenantPrompt(
        "Gaya santai",
        "Sedang bekerja sampai pukul 17.00",
        "Toko buka 09.00-20.00",
      );
      expect(prompt).toContain("PERSONA TAMBAHAN:\nGaya santai");
      expect(prompt).toContain(
        "KONTEKS AFK YANG BOLEH DISAMPAIKAN: Sedang bekerja sampai pukul 17.00",
      );
      expect(prompt).toContain("KNOWLEDGE BASE:\nToko buka 09.00-20.00");
    });
  });

  test("calculates stable pagination totals", () => {
    expect(pageCount(0, 10)).toBe(1);
    expect(pageCount(10, 10)).toBe(1);
    expect(pageCount(11, 10)).toBe(2);
    expect(pageCount(101, 25)).toBe(5);
  });
});
