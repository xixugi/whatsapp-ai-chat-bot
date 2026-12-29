import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { StateStore } from "../src/state-store.js";

const directories: string[] = [];

async function createStore() {
  const directory = await mkdtemp(path.join(tmpdir(), "whatsapp-ai-chat-bot-"));
  directories.push(directory);
  const filePath = path.join(directory, "state.json");
  return { filePath, store: await StateStore.load(filePath, false) };
}

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

describe("StateStore takeover rules", () => {
  test("starts in human mode until BRB is activated", async () => {
    const { store } = await createStore();
    const jid = "628123@s.whatsapp.net";

    expect(store.shouldAiReply(jid)).toBe(false);
    await store.setGlobalAi(true);
    expect(store.shouldAiReply(jid)).toBe(true);
  });

  test("manual takeover pauses only the selected chat", async () => {
    const { store } = await createStore();
    const first = "628111@s.whatsapp.net";
    const second = "628222@s.whatsapp.net";

    await store.setGlobalAi(true);
    await store.setConversationAi(first, false);

    expect(store.shouldAiReply(first)).toBe(false);
    expect(store.shouldAiReply(second)).toBe(true);
  });

  test("resuming a chat restores AI only while global BRB is active", async () => {
    const { store } = await createStore();
    const jid = "628333@s.whatsapp.net";

    await store.setGlobalAi(true);
    await store.setConversationAi(jid, false);
    await store.setConversationAi(jid, true);
    expect(store.shouldAiReply(jid)).toBe(true);

    await store.setGlobalAi(false);
    expect(store.shouldAiReply(jid)).toBe(false);
  });

  test("takeover can expire without changing the global mode", async () => {
    const { store } = await createStore();
    const jid = "628444@s.whatsapp.net";
    const now = Date.now();

    await store.setGlobalAi(true);
    await store.setConversationAi(jid, true, 1);
    expect(store.shouldAiReply(jid, now)).toBe(true);
    expect(store.shouldAiReply(jid, now + 1_100)).toBe(false);
    expect(store.isGlobalAiEnabled).toBe(true);
  });

  test("persists human ownership and conversation context", async () => {
    const { filePath, store } = await createStore();
    const jid = "628555@s.whatsapp.net";

    await store.setGlobalAi(true);
    await store.setConversationAi(jid, false);
    await store.recordMessage(
      jid,
      { role: "owner", text: "Saya balas sendiri" },
      12,
    );

    const reloaded = await StateStore.load(filePath, false);
    expect(reloaded.isGlobalAiEnabled).toBe(true);
    expect(reloaded.shouldAiReply(jid)).toBe(false);
    expect(reloaded.getContext(jid).at(-1)?.text).toBe("Saya balas sendiri");
  });
});
