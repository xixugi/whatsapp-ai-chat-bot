import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ConversationState, PersistedState, PublicState } from "./types.js";

const DAY = 24 * 60 * 60 * 1000;

export class StateStore {
  private state: PersistedState;
  private readonly listeners = new Set<(state: PublicState) => void>();

  private constructor(
    private readonly filePath: string,
    state: PersistedState,
  ) {
    this.state = state;
  }

  static async load(filePath: string, defaultGlobalAi: boolean) {
    try {
      const contents = await readFile(filePath, "utf8");
      const parsed = JSON.parse(contents) as PersistedState;
      if (parsed.version !== 1 || typeof parsed.globalAiEnabled !== "boolean") {
        throw new Error("Unsupported state file format");
      }
      return new StateStore(filePath, parsed);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
      return new StateStore(filePath, {
        version: 1,
        globalAiEnabled: defaultGlobalAi,
        conversations: {},
      });
    }
  }

  get isGlobalAiEnabled() {
    return this.state.globalAiEnabled;
  }

  async setGlobalAi(enabled: boolean) {
    this.state.globalAiEnabled = enabled;
    this.state.globalActivatedAt = enabled ? Date.now() : undefined;
    for (const conversation of Object.values(this.state.conversations)) {
      conversation.mode = enabled ? "ai" : "human";
      conversation.manualOverride = !enabled;
      conversation.takeoverUntil = undefined;
    }
    await this.persist();
  }

  getConversation(jid: string) {
    const existing = this.state.conversations[jid];
    if (existing) return existing;

    const conversation: ConversationState = {
      jid,
      mode: this.state.globalAiEnabled ? "ai" : "human",
      manualOverride: !this.state.globalAiEnabled,
      messages: [],
      updatedAt: Date.now(),
    };
    this.state.conversations[jid] = conversation;
    return conversation;
  }

  async touchConversation(jid: string, changes: Partial<ConversationState>) {
    const conversation = this.getConversation(jid);
    Object.assign(conversation, changes, { updatedAt: Date.now() });
    await this.persist();
    return conversation;
  }

  async setConversationAi(jid: string, enabled: boolean, durationSeconds = 0) {
    const now = Date.now();
    return this.touchConversation(jid, {
      mode: enabled ? "ai" : "human",
      manualOverride: !enabled,
      takeoverUntil:
        enabled && durationSeconds > 0
          ? now + durationSeconds * 1000
          : undefined,
    });
  }

  shouldAiReply(jid: string, now = Date.now()) {
    const conversation = this.getConversation(jid);
    if (!this.state.globalAiEnabled || conversation.manualOverride) return false;
    if (conversation.takeoverUntil && conversation.takeoverUntil <= now) return false;
    return true;
  }

  async recordMessage(
    jid: string,
    message: Pick<ConversationState["messages"][number], "role" | "text">,
    maxMessages: number,
  ) {
    const conversation = this.getConversation(jid);
    conversation.messages.push({ ...message, timestamp: Date.now() });
    conversation.messages = conversation.messages.slice(-maxMessages);
    conversation.updatedAt = Date.now();
    await this.persist();
  }

  getContext(jid: string) {
    return [...this.getConversation(jid).messages];
  }

  getPublicState(): PublicState {
    const conversations = Object.values(this.state.conversations)
      .filter((conversation) => conversation.updatedAt > Date.now() - 30 * DAY)
      .sort((left, right) => right.updatedAt - left.updatedAt)
      .map((conversation) => ({
        ...conversation,
        effectiveMode: this.shouldAiReply(conversation.jid)
          ? ("ai" as const)
          : ("human" as const),
      }));

    return {
      globalAiEnabled: this.state.globalAiEnabled,
      takeoverActive: this.state.globalAiEnabled,
      globalActivatedAt: this.state.globalActivatedAt,
      conversations,
    };
  }

  subscribe(listener: (state: PublicState) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit() {
    const snapshot = this.getPublicState();
    for (const listener of this.listeners) listener(snapshot);
  }

  private async persist() {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const temporaryPath = `${this.filePath}.tmp`;
    await writeFile(temporaryPath, JSON.stringify(this.state, null, 2), "utf8");
    await rename(temporaryPath, this.filePath);
    this.emit();
  }
}
