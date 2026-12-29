import type { AppConfig } from "./config.js";
import type { StateStore } from "./state-store.js";

export class TakeoverController {
  constructor(
    private readonly store: StateStore,
    private readonly config: AppConfig,
  ) {}

  activateAll() {
    return this.store.setGlobalAi(true);
  }

  pauseAll() {
    return this.store.setGlobalAi(false);
  }

  pauseChat(jid: string) {
    return this.store.setConversationAi(jid, false);
  }

  resumeChat(jid: string) {
    return this.store.setConversationAi(
      jid,
      true,
      this.config.TAKEOVER_EXPIRES_SECONDS,
    );
  }

  canReply(jid: string) {
    return this.store.shouldAiReply(jid);
  }

  publicState() {
    return this.store.getPublicState();
  }
}
