import {
  Browsers,
  DisconnectReason,
  generateMessageIDV2,
  jidNormalizedUser,
  makeWASocket,
  useMultiFileAuthState,
  type WAMessage,
  type WASocket,
} from "@whiskeysockets/baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";
import type { AppConfig } from "./config.js";
import type { GeminiClient } from "./gemini-client.js";
import type { StateStore } from "./state-store.js";
import type { TakeoverController } from "./takeover-controller.js";
import type { RuntimeStatus } from "./types.js";

const BOT_SENT_MESSAGE_IDS = new Set<string>();
const COMMAND_PREFIX = "!";

export class WhatsAppBot {
  private socket?: WASocket;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private readonly pending = new Map<string, string[]>();
  private readonly debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private runtime: RuntimeStatus = { connected: false, pairingRequired: false };
  private readonly runtimeListeners = new Set<(status: RuntimeStatus) => void>();

  constructor(
    private readonly store: StateStore,
    private readonly takeover: TakeoverController,
    private readonly gemini: GeminiClient,
    private readonly config: AppConfig,
    private readonly logger = pino({ level: process.env.LOG_LEVEL ?? "info" }),
  ) {}

  async start() {
    await this.connect();
  }

  async stop() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    for (const timer of this.debounceTimers.values()) clearTimeout(timer);
    this.socket?.end(new Error("Application stopping"));
  }

  getStatus() {
    return { ...this.runtime };
  }

  subscribeStatus(listener: (status: RuntimeStatus) => void) {
    this.runtimeListeners.add(listener);
    return () => this.runtimeListeners.delete(listener);
  }

  private async connect() {
    const { state, saveCreds } = await useMultiFileAuthState(this.config.AUTH_DIR);
    const socket = makeWASocket({
      auth: state,
      browser: Browsers.ubuntu("Chrome"),
      logger: this.logger.child({ component: "baileys" }),
      syncFullHistory: false,
      markOnlineOnConnect: false,
    });
    this.socket = socket;

    socket.ev.on("creds.update", saveCreds);
    socket.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        qrcode.generate(qr, { small: true });
        this.setRuntime({
          connected: false,
          pairingRequired: true,
          qrCode: qr,
          lastEventAt: Date.now(),
        });
      }

      if (connection === "open") {
        this.setRuntime({
          connected: true,
          pairingRequired: false,
          qrCode: undefined,
          phone: socket.user?.id,
          lastEventAt: Date.now(),
        });
        this.logger.info({ phone: socket.user?.id }, "WhatsApp connected");
      }

      if (connection === "close") {
        this.setRuntime({
          ...this.runtime,
          connected: false,
          lastEventAt: Date.now(),
        });
        const statusCode = (
          lastDisconnect?.error as
            | { output?: { statusCode?: number } }
            | undefined
        )?.output?.statusCode;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
        this.logger.warn({ statusCode, shouldReconnect }, "WhatsApp disconnected");
        if (shouldReconnect) {
          this.reconnectTimer = setTimeout(() => void this.connect(), 3_000);
        }
      }
    });

    socket.ev.on("messages.upsert", ({ messages, type }) => {
      void this.handleMessages(messages, type).catch((error) => {
        this.logger.error(
          { error: serializeError(error) },
          "Failed to process WhatsApp messages",
        );
      });
    });
  }

  private async handleMessages(
    messages: WAMessage[],
    type: "append" | "notify",
  ) {
    for (const message of messages) {
      const remoteJid = message.key.remoteJid
        ? jidNormalizedUser(message.key.remoteJid)
        : undefined;
      const text = this.extractText(message);
      if (!remoteJid || !text || type !== "notify" || remoteJid === "status@broadcast") {
        continue;
      }

      this.setRuntime({ ...this.runtime, lastEventAt: Date.now() });

      if (message.key.fromMe) {
        await this.handleOutgoingMessage(message, remoteJid, text);
      } else {
        await this.handleIncomingMessage(message, remoteJid, text);
      }
    }
  }

  private async handleOutgoingMessage(message: WAMessage, jid: string, text: string) {
    const messageId = message.key.id;
    if (messageId && BOT_SENT_MESSAGE_IDS.delete(messageId)) return;

    if (text.startsWith(COMMAND_PREFIX)) {
      await this.handleCommand(jid, text);
      return;
    }

    await this.store.recordMessage(
      jid,
      { role: "owner", text },
      this.config.MAX_CONTEXT_MESSAGES,
    );
    await this.store.touchConversation(jid, { lastHumanAt: Date.now() });

    if (this.config.AUTO_PAUSE_ON_HUMAN_REPLY && this.takeover.canReply(jid)) {
      await this.takeover.pauseChat(jid);
      this.logger.info({ jid }, "AI paused because the owner replied manually");
    }
  }

  private async handleIncomingMessage(message: WAMessage, jid: string, text: string) {
    if (jid.endsWith("@newsletter")) return;
    if (jid.endsWith("@g.us") && !this.config.ALLOW_GROUPS) return;
    if (!jid.endsWith("@s.whatsapp.net") && !jid.endsWith("@lid") && !jid.endsWith("@g.us")) {
      return;
    }
    if (
      this.config.AI_ALLOWED_JIDS.length > 0 &&
      !this.config.AI_ALLOWED_JIDS.includes(jid)
    ) {
      return;
    }

    await this.store.touchConversation(jid, { name: message.pushName ?? undefined });
    await this.store.recordMessage(
      jid,
      { role: "contact", text },
      this.config.MAX_CONTEXT_MESSAGES,
    );
    if (!this.takeover.canReply(jid)) return;

    const queued = this.pending.get(jid) ?? [];
    queued.push(text);
    this.pending.set(jid, queued);
    const previousTimer = this.debounceTimers.get(jid);
    if (previousTimer) clearTimeout(previousTimer);
    this.debounceTimers.set(
      jid,
      setTimeout(() => {
        this.debounceTimers.delete(jid);
        void this.generateReply(jid).catch((error) => {
          this.logger.error({ jid, error: serializeError(error) }, "AI reply failed");
        });
      }, this.config.MESSAGE_DEBOUNCE_MS),
    );
  }

  private async generateReply(jid: string) {
    const queuedTexts = this.pending.get(jid) ?? [];
    this.pending.delete(jid);
    if (queuedTexts.length === 0 || !this.takeover.canReply(jid)) return;

    const socket = this.socket;
    if (!socket || !this.runtime.connected) {
      throw new Error("Cannot send AI reply while WhatsApp is disconnected");
    }

    await socket.sendPresenceUpdate("composing", jid);
    const response = await this.gemini.reply(jid, this.store.getContext(jid));
    if (!this.takeover.canReply(jid)) {
      this.logger.info({ jid }, "AI reply cancelled after a human takeover");
      return;
    }

    await this.sendBotMessage(jid, response);
    await this.store.recordMessage(
      jid,
      { role: "ai", text: response },
      this.config.MAX_CONTEXT_MESSAGES,
    );
    await this.store.touchConversation(jid, { lastAiAt: Date.now() });
  }

  private async handleCommand(jid: string, rawCommand: string) {
    const [command = "", rawTarget = ""] = rawCommand.trim().split(/\s+/, 2);
    const target = rawTarget ? this.normalizeJid(rawTarget) : jid;
    let statusText = "";

    switch (command.toLowerCase()) {
      case "!brb":
        await this.takeover.activateAll();
        statusText =
          "Mode BRB aktif. AI mengambil alih balasan. Pesan manualmu akan kembali mem-pause chat terkait.";
        break;
      case "!back":
      case "!stop":
        await this.takeover.pauseAll();
        statusText = "Kamu kembali. Seluruh takeover AI dihentikan.";
        break;
      case "!pause":
        await this.takeover.pauseChat(target);
        statusText = `AI dipause untuk ${target}.`;
        break;
      case "!resume":
        if (this.takeover.publicState().globalAiEnabled) {
          await this.takeover.resumeChat(target);
          statusText = `AI dilanjutkan untuk ${target}.`;
        } else {
          statusText = "Aktifkan mode BRB dulu dengan !brb.";
        }
        break;
      case "!status":
        statusText = this.statusMessage(target);
        break;
      default:
        return;
    }

    await this.sendBotMessage(jid, statusText);
  }

  private statusMessage(jid: string) {
    const state = this.takeover.publicState();
    const conversation = state.conversations.find((item) => item.jid === jid);
    return [
      `Status: ${state.globalAiEnabled ? "BRB / AI aktif" : "manual / AI nonaktif"}`,
      `Chat ini: ${conversation?.effectiveMode ?? "human"}`,
      "Command: !brb, !back, !pause, !resume, !status",
    ].join("\n");
  }

  private normalizeJid(value: string) {
    if (/@(s\.whatsapp\.net|lid|g\.us)$/.test(value)) return value;
    const digits = value.replace(/\D/g, "");
    return digits ? `${digits}@s.whatsapp.net` : value;
  }

  private async sendBotMessage(jid: string, text: string) {
    const socket = this.socket;
    if (!socket) {
      throw new Error("Cannot send a message while the WhatsApp socket is unavailable");
    }

    const messageId = generateMessageIDV2(socket.user?.id);
    BOT_SENT_MESSAGE_IDS.add(messageId);
    try {
      const sent = await socket.sendMessage(jid, { text }, { messageId });
      return sent;
    } catch (error) {
      BOT_SENT_MESSAGE_IDS.delete(messageId);
      throw error;
    } finally {
      setTimeout(() => BOT_SENT_MESSAGE_IDS.delete(messageId), 60_000).unref();
    }
  }

  private extractText(message: WAMessage) {
    const content = message.message;
    if (!content) return "";
    return (
      content.conversation ??
      content.extendedTextMessage?.text ??
      content.ephemeralMessage?.message?.conversation ??
      content.ephemeralMessage?.message?.extendedTextMessage?.text ??
      content.imageMessage?.caption ??
      content.videoMessage?.caption ??
      content.documentMessage?.caption ??
      ""
    ).trim();
  }

  private setRuntime(status: RuntimeStatus) {
    this.runtime = status;
    for (const listener of this.runtimeListeners) listener(this.getStatus());
  }
}

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
      cause: serializeCause(error.cause),
    };
  }
  return { value: String(error) };
}

function serializeCause(cause: unknown): unknown {
  if (cause === undefined) return undefined;
  return serializeError(cause);
}
