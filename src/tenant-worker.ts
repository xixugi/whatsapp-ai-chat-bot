import path from "node:path";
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
import type { TenantEncryption } from "./encryption.js";
import { GeminiClient } from "./gemini-client.js";
import { GeminiApiError } from "./gemini-client.js";
import { reviewSensitiveMessage } from "./safety.js";
import type { SaasConfig } from "./saas-config.js";
import type { TenantRepository } from "./tenant-repository.js";
import type { WhatsAppRuntime } from "./tenant-types.js";

const sentMessageIds = new Set<string>();

export class ConversationTaskQueue {
  private readonly active = new Set<string>();
  private readonly queued = new Map<string, () => Promise<void>>();

  async run(jid: string, task: () => Promise<void>) {
    if (this.active.has(jid)) {
      this.queued.set(jid, task);
      return;
    }

    this.active.add(jid);
    let nextTask: (() => Promise<void>) | undefined = task;
    let firstError: unknown;
    try {
      while (nextTask) {
        try {
          await nextTask();
        } catch (error) {
          firstError ??= error;
        }
        nextTask = this.queued.get(jid);
        this.queued.delete(jid);
      }
    } finally {
      this.active.delete(jid);
      this.queued.delete(jid);
    }
    if (firstError) throw firstError;
  }
}

export class TenantWorker {
  private socket?: WASocket;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private reconnectAttempts = 0;
  private stopped = false;
  private intentionalLogout = false;
  private readonly replyQueue = new ConversationTaskQueue();
  private readonly debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private runtime: WhatsAppRuntime = {
    status: "disconnected",
    pairingQr: null,
    phoneJid: null,
    lastError: null,
  };

  constructor(
    readonly userId: string,
    private readonly repository: TenantRepository,
    private readonly encryption: TenantEncryption,
    private readonly config: SaasConfig,
    private readonly onUpdate: (userId: string, runtime: WhatsAppRuntime) => void,
    private readonly logger = pino({ level: process.env.LOG_LEVEL ?? "info" }),
  ) {}

  async start() {
    this.stopped = false;
    if (!this.socket) await this.connect();
  }

  async stop() {
    this.stopped = true;
    this.clearReconnect();
    for (const timer of this.debounceTimers.values()) clearTimeout(timer);
    this.debounceTimers.clear();
    this.socket?.end(new Error("Worker stopped"));
    this.socket = undefined;
    await this.setRuntime({ status: "disconnected", pairingQr: null });
  }

  async logout() {
    this.stopped = true;
    this.intentionalLogout = true;
    if (this.socket) {
      try {
        await this.socket.logout();
      } catch {
        this.logger.warn({ userId: this.userId }, "WhatsApp logout request failed");
      }
    }
    await this.stop();
    this.intentionalLogout = false;
  }

  getStatus() {
    return { ...this.runtime };
  }

  private async connect() {
    if (this.stopped) return;
    this.clearReconnect();
    await this.setRuntime({ status: "connecting", lastError: null });
    const authDirectory = path.join(
      this.config.WHATSAPP_AUTH_DIR,
      this.userId,
    );
    const { state, saveCreds } = await useMultiFileAuthState(authDirectory);
    const shouldSuppressLogoutError = () => this.intentionalLogout;
    const baileysLogger = pino({
      level: process.env.LOG_LEVEL ?? "info",
      hooks: {
        logMethod(args, method, level) {
          if (shouldSuppressLogoutError() && level >= 50) return;
          method.apply(this, args);
        },
      },
    }).child({ component: "baileys", userId: this.userId });
    const socket = makeWASocket({
      auth: state,
      browser: Browsers.ubuntu("Chrome"),
      logger: baileysLogger,
      syncFullHistory: false,
      markOnlineOnConnect: false,
    });
    this.socket = socket;
    socket.ev.on("creds.update", saveCreds);
    socket.ev.on("connection.update", async (update) => {
      if (update.qr) {
        await this.setRuntime({
          status: "pairing",
          pairingQr: update.qr,
          lastError: null,
        });
      }
      if (update.connection === "open") {
        const reconnectAttempts = this.reconnectAttempts;
        this.reconnectAttempts = 0;
        try {
          await this.repository.resolveEscalationsByType(
            this.userId,
            "whatsapp",
          );
        } catch (error) {
          this.logger.error(
            { userId: this.userId, error },
            "Failed to resolve WhatsApp escalations",
          );
        }
        await this.recordActivity("whatsapp_connected", { reconnectAttempts });
        await this.setRuntime({
          status: "connected",
          pairingQr: null,
          phoneJid: socket.user?.id ?? null,
          lastError: null,
        });
      }
      if (update.connection === "close") {
        const statusCode = (
          update.lastDisconnect?.error as
            | { output?: { statusCode?: number } }
            | undefined
        )?.output?.statusCode;
        const reconnect = statusCode !== DisconnectReason.loggedOut;
        const expectedLogout =
          this.intentionalLogout || this.stopped || statusCode === DisconnectReason.loggedOut;
        const isCurrentSocket = this.socket === socket;
        await this.setRuntime({
          status: "disconnected",
          pairingQr: null,
          lastError: expectedLogout
            ? null
            : update.lastDisconnect?.error?.message ?? null,
        });
        if (isCurrentSocket) this.socket = undefined;
        if (isCurrentSocket && reconnect && !expectedLogout) {
          await this.recordActivity("whatsapp_disconnected", {
            reconnecting: true,
          });
          await this.createNotification({
            type: "whatsapp_disconnected",
            title: "WhatsApp terputus",
            body: "Worker sedang mencoba menyambungkan kembali secara otomatis.",
            data: { reconnectAttempts: this.reconnectAttempts },
          });
          await this.createEscalation({
            type: "whatsapp",
            title: "WhatsApp terputus",
            detail: "Reconnect otomatis sedang berjalan.",
          });
          this.emitRuntime();
          this.scheduleReconnect();
        }
      }
    });
    socket.ev.on("messages.upsert", ({ messages, type }) => {
      if (type === "notify") {
        void this.handleMessages(messages).catch((error) =>
          this.logWorkerError(error),
        );
      }
    });
  }

  private async handleMessages(messages: WAMessage[]) {
    for (const message of messages) {
      const jid = message.key.remoteJid
        ? jidNormalizedUser(message.key.remoteJid)
        : undefined;
      const text = extractText(message);
      if (!jid || !text || jid === "status@broadcast") continue;

      if (message.key.fromMe) {
        await this.handleOutgoing(message, jid, text);
      } else {
        await this.handleIncoming(message, jid, text);
      }
    }
  }

  private async handleOutgoing(message: WAMessage, jid: string, text: string) {
    if (message.key.id && sentMessageIds.delete(message.key.id)) return;
    if (text.startsWith("!")) {
      const inserted = await this.repository.recordMessage(
        this.userId,
        jid,
        "owner",
        text,
        message.key.id ?? undefined,
      );
      if (!inserted) return;
      await this.handleCommand(jid, text);
      this.emitRuntime();
      return;
    }
    await this.repository.touchConversation(this.userId, jid, {
      lastHumanAt: new Date(),
    });
    const inserted = await this.repository.recordMessage(
      this.userId,
      jid,
      "owner",
      text,
      message.key.id ?? undefined,
    );
    if (!inserted) return;
    const settings = await this.repository.getSettings(this.userId);
    if (
      settings.autoPauseOnHumanReply &&
      (await this.repository.canAiReply(this.userId, jid))
    ) {
      await this.repository.setConversationMode(this.userId, jid, false);
    }
    this.emitRuntime();
  }

  private async handleIncoming(message: WAMessage, jid: string, text: string) {
    const settings = await this.repository.getSettings(this.userId);
    if (jid.endsWith("@newsletter")) return;
    if (jid.endsWith("@g.us") && !settings.allowGroups) return;
    if (
      !jid.endsWith("@s.whatsapp.net") &&
      !jid.endsWith("@lid") &&
      !jid.endsWith("@g.us")
    ) {
      return;
    }
    if (settings.allowedJids.length > 0 && !settings.allowedJids.includes(jid)) {
      return;
    }

    await this.repository.touchConversation(this.userId, jid, {
      displayName: message.pushName ?? undefined,
    });
    const inserted = await this.repository.recordMessage(
      this.userId,
      jid,
      "contact",
      text,
      message.key.id ?? undefined,
    );
    if (!inserted) return;
    this.emitRuntime();
    const decision = await this.repository.getAiDecision(this.userId, jid);
    await this.repository.recordAiDecision(
      this.userId,
      jid,
      decision.reason,
      decision.detail,
    );
    if (decision.reason !== "eligible") return;
    if (settings.safeModeEnabled) {
      const safety = reviewSensitiveMessage(text);
      if (safety.blocked) {
        await this.repository.markReviewRequired(
          this.userId,
          jid,
          safety.reason ?? "sensitive",
        );
        await this.createNotification({
          type: "review_required",
          title: "Percakapan memerlukan review",
          body: `${message.pushName ?? jid.split("@")[0]} mengirim pesan sensitif. AI dijeda untuk chat ini.`,
          data: { jid, category: safety.category },
        });
        await this.createEscalation({
          jid,
          type: "review",
          title: "Pesan memerlukan review",
          detail: `Kategori: ${safety.category ?? "sensitive"}`,
        });
        await this.recordActivity("conversation_review_required", {
          jid,
          category: safety.category,
        });
        this.emitRuntime();
        return;
      }
    }

    const existing = this.debounceTimers.get(jid);
    if (existing) clearTimeout(existing);
    this.debounceTimers.set(
      jid,
      setTimeout(
        () =>
          void this.replyQueue.run(jid, () => this.generateReply(jid)).catch(
            async (error) => {
              await this.recordActivity("ai_reply_failed", {
                jid,
                error: error instanceof Error ? error.message : String(error),
              });
              await this.createNotification({
                type: "ai_failed",
                title: "Balasan AI gagal",
                body: "Periksa konfigurasi Gemini atau quota API key.",
                data: { jid },
              });
              await this.createEscalation({
                jid,
                type: "ai_failure",
                title: "Balasan AI gagal",
                detail: error instanceof Error ? error.message : String(error),
              });
              await this.setRuntime({
                lastError: error instanceof Error ? error.message : String(error),
              });
              this.logWorkerError(error);
            },
          ),
        settings.messageDebounceMs,
      ),
    );
  }

  private async generateReply(jid: string) {
    this.debounceTimers.delete(jid);
    const preflight = await this.repository.getAiDecision(this.userId, jid);
    if (preflight.reason !== "eligible") {
      await this.repository.recordAiDecision(
        this.userId,
        jid,
        preflight.reason,
        preflight.detail,
      );
      return;
    }
    const replyRule = await this.repository.getConversationRule(this.userId, jid);
    if (replyRule?.replyMode === "manual") {
      await this.repository.recordAiDecision(
        this.userId,
        jid,
        "contact-manual-mode",
        { replyMode: replyRule.replyMode },
      );
      return;
    }
    if (!this.socket || this.runtime.status !== "connected") {
      throw new Error("WhatsApp is not connected");
    }
    const settings = await this.repository.getSettings(this.userId);
    if (!settings.geminiApiKeyEncrypted) {
      throw new Error("Gemini API key belum dikonfigurasi di Settings");
    }
    const client = new GeminiClient({
      GEMINI_API_KEY: this.encryption.decrypt(settings.geminiApiKeyEncrypted),
      GEMINI_MODEL: settings.geminiModel,
      AI_SYSTEM_PROMPT: buildTenantPrompt(
        (await this.repository.getConversationRule(this.userId, jid))?.customPersona ??
          settings.systemPrompt,
        settings.awayContext,
        await this.repository.getContactKnowledgeContext(this.userId, jid),
      ),
    });
    const context = await this.repository.getMessages(
      this.userId,
      jid,
      settings.maxContextMessages,
    );
    await this.socket.sendPresenceUpdate("composing", jid);
    const startedAt = Date.now();
    try {
      const response = await client.reply(
        jid,
        context.map((message) => ({
          ...message,
          timestamp: Date.parse(message.timestamp),
        })),
      );
      const after = await this.repository.getAiDecision(this.userId, jid);
      if (after.reason !== "eligible") {
        await this.repository.recordAiDecision(
          this.userId,
          jid,
          after.reason,
          after.detail,
        );
        return;
      }
      const rule = replyRule;
      if (rule?.replyMode === "approval") {
        await this.repository.createAiDraft(this.userId, {
          jid,
          body: response,
          model: settings.geminiModel,
          latencyMs: Date.now() - startedAt,
          inputTokens: client.lastUsage.inputTokens,
          outputTokens: client.lastUsage.outputTokens,
        });
        await this.repository.recordAiDecision(
          this.userId,
          jid,
          "awaiting-approval",
          { replyMode: rule.replyMode },
        );
        await this.createEscalation({
          jid,
          type: "approval",
          title: "Draft AI menunggu persetujuan",
          detail: "Buka percakapan untuk menyetujui atau menolak draft.",
        });
        await this.createNotification({
          type: "approval_required",
          title: "Draft AI siap direview",
          body: "Satu balasan menunggu persetujuan sebelum dikirim.",
          data: { jid },
        });
        this.emitRuntime();
        return;
      }
      const sent = await this.sendBotMessage(jid, response);
      await this.repository.recordMessage(
        this.userId,
        jid,
        "ai",
        response,
        sent.messageId,
      );
      await this.repository.touchConversation(this.userId, jid, {
        lastAiAt: new Date(),
      });
      await this.repository.recordAiDecision(
        this.userId,
        jid,
        "sent",
        { replyMode: rule?.replyMode ?? "auto" },
      );
      await this.recordAiMetric({
        jid,
        status: "success",
        model: settings.geminiModel,
        latencyMs: Date.now() - startedAt,
        inputTokens: client.lastUsage.inputTokens,
        outputTokens: client.lastUsage.outputTokens,
      });
      await this.recordActivity("ai_reply_sent", {
        jid,
        contextMessages: context.length,
        model: settings.geminiModel,
        latencyMs: Date.now() - startedAt,
      });
    } catch (error) {
      await this.recordAiMetric({
        jid,
        status: "failed",
        model: settings.geminiModel,
        latencyMs: Date.now() - startedAt,
        errorCode: error instanceof GeminiApiError ? error.code : "worker",
        inputTokens: client.lastUsage.inputTokens,
        outputTokens: client.lastUsage.outputTokens,
      });
      throw error;
    }
    await this.setRuntime({ lastError: null });
    this.emitRuntime();
  }

  private async handleCommand(jid: string, raw: string) {
    const [command = "", rawTarget = ""] = raw.trim().split(/\s+/, 2);
    const target = rawTarget ? normalizeJid(rawTarget) : jid;
    if (command === "!brb") {
      await this.repository.setGlobalAi(this.userId, true);
      await this.sendBotMessage(jid, "Mode BRB aktif. Balasan akan diteruskan sementara.");
    } else if (command === "!back" || command === "!stop") {
      await this.repository.setGlobalAi(this.userId, false);
      await this.sendBotMessage(jid, "Kamu kembali. Seluruh takeover dihentikan.");
    } else if (command === "!pause") {
      await this.repository.setConversationMode(this.userId, target, false);
      await this.sendBotMessage(jid, `AI dipause untuk ${target}.`);
    } else if (command === "!resume") {
      const settings = await this.repository.getSettings(this.userId);
      await this.sendBotMessage(
        jid,
        settings.globalAiEnabled
          ? `AI dilanjutkan untuk ${target}.`
          : "Aktifkan mode BRB dulu dengan !brb.",
      );
      if (settings.globalAiEnabled) {
        await this.repository.setConversationMode(this.userId, target, true);
      }
    } else if (command === "!status") {
      const settings = await this.repository.getSettings(this.userId);
      const canReply = await this.repository.canAiReply(this.userId, target);
      await this.sendBotMessage(
        jid,
        `Status global: ${settings.globalAiEnabled ? "AI aktif" : "manual"}\nChat ini: ${canReply ? "AI" : "manual"}`,
      );
    } else {
      return;
    }
    this.emitRuntime();
  }

  private async sendBotMessage(jid: string, text: string) {
    const socket = this.socket;
    if (!socket) throw new Error("WhatsApp socket is unavailable");
    const messageId = generateMessageIDV2(socket.user?.id);
    sentMessageIds.add(messageId);
    try {
      const result = await socket.sendMessage(jid, { text }, { messageId });
      return { result, messageId };
    } catch (error) {
      sentMessageIds.delete(messageId);
      throw error;
    } finally {
      setTimeout(() => sentMessageIds.delete(messageId), 60_000).unref();
    }
  }

  async sendManualMessage(jid: string, text: string) {
    const sent = await this.sendBotMessage(jid, text);
    await this.repository.recordMessage(
      this.userId,
      jid,
      "owner",
      text,
      sent.messageId,
    );
    await this.repository.touchConversation(this.userId, jid, {
      lastHumanAt: new Date(),
    });
    await this.repository.setConversationMode(this.userId, jid, false);
    this.emitRuntime();
  }

  async sendApprovedDraft(jid: string, text: string) {
    const sent = await this.sendBotMessage(jid, text);
    await this.repository.recordMessage(
      this.userId,
      jid,
      "ai",
      text,
      sent.messageId,
    );
    await this.repository.touchConversation(this.userId, jid, {
      lastAiAt: new Date(),
    });
    await this.repository.recordAiDecision(
      this.userId,
      jid,
      "approved-and-sent",
      {},
    );
    this.emitRuntime();
  }

  private async createEscalation(values: {
    jid?: string;
    type: string;
    title: string;
    detail: string;
  }) {
    try {
      await this.repository.createEscalation(this.userId, values);
    } catch (error) {
      this.logger.error(
        { userId: this.userId, type: values.type, error },
        "Failed to create escalation",
      );
    }
  }

  private async setRuntime(update: Partial<WhatsAppRuntime>) {
    this.runtime = { ...this.runtime, ...update };
    await this.repository.setWhatsAppRuntime(this.userId, update);
    this.emitRuntime();
  }

  private emitRuntime() {
    this.onUpdate(this.userId, this.getStatus());
  }

  private scheduleReconnect() {
    if (this.stopped || this.intentionalLogout || this.reconnectTimer) return;
    const delay = reconnectDelay(++this.reconnectAttempts);
    this.logger.warn(
      { userId: this.userId, attempt: this.reconnectAttempts, delay },
      "Scheduling WhatsApp reconnect",
    );
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.connect().catch(async (error) => {
        await this.recordActivity("whatsapp_reconnect_failed", {
          attempt: this.reconnectAttempts,
          error: error instanceof Error ? error.message : String(error),
        });
        await this.setRuntime({
          status: "disconnected",
          pairingQr: null,
          lastError: error instanceof Error ? error.message : String(error),
        });
        this.logWorkerError(error);
        this.scheduleReconnect();
      });
    }, delay);
  }

  private clearReconnect() {
    if (!this.reconnectTimer) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
  }

  private async recordActivity(
    action: string,
    metadata: Record<string, unknown>,
  ) {
    try {
      await this.repository.audit(this.userId, action, metadata);
    } catch (error) {
      this.logger.error(
        { userId: this.userId, action, error },
        "Failed to record worker activity",
      );
    }
  }

  private async createNotification(values: {
    type: string;
    title: string;
    body: string;
    data?: Record<string, unknown>;
  }) {
    try {
      await this.repository.createNotification(this.userId, values);
    } catch (error) {
      this.logger.error(
        { userId: this.userId, type: values.type, error },
        "Failed to create tenant notification",
      );
    }
  }

  private async recordAiMetric(values: {
    jid: string;
    status: "success" | "failed";
    model: string;
    latencyMs: number;
    retryCount?: number;
    errorCode?: string;
    inputTokens?: number;
    outputTokens?: number;
  }) {
    try {
      await this.repository.recordAiOperation(this.userId, values);
    } catch (error) {
      this.logger.error(
        { userId: this.userId, status: values.status, error },
        "Failed to record AI operation",
      );
    }
  }

  private logWorkerError(error: unknown) {
    this.logger.error(
      {
        userId: this.userId,
        error:
          error instanceof Error
            ? { name: error.name, message: error.message, stack: error.stack }
            : String(error),
      },
      "Tenant worker failed",
    );
  }
}

export class TenantWorkerManager {
  private readonly workers = new Map<string, TenantWorker>();

  constructor(
    private readonly repository: TenantRepository,
    private readonly encryption: TenantEncryption,
    private readonly config: SaasConfig,
    private readonly listener: (userId: string) => void,
  ) {}

  async startExisting() {
    for (const userId of await this.repository.listLinkedUserIds()) {
      await this.ensure(userId);
    }
  }

  async ensure(userId: string) {
    let worker = this.workers.get(userId);
    if (!worker) {
      worker = new TenantWorker(
        userId,
        this.repository,
        this.encryption,
        this.config,
        (id) => this.listener(id),
      );
      this.workers.set(userId, worker);
      await worker.start();
    }
    return worker;
  }

  async logout(userId: string) {
    await this.workers.get(userId)?.logout();
    this.workers.delete(userId);
  }

  async sendManualMessage(userId: string, jid: string, text: string) {
    const worker = await this.ensure(userId);
    await worker.sendManualMessage(jid, text);
  }

  async sendApprovedDraft(userId: string, jid: string, text: string) {
    const worker = await this.ensure(userId);
    await worker.sendApprovedDraft(jid, text);
  }

  getStatus(userId: string) {
    return (
      this.workers.get(userId)?.getStatus() ?? {
        status: "disconnected",
        pairingQr: null,
        phoneJid: null,
        lastError: null,
      }
    );
  }

  activeCount() {
    return this.workers.size;
  }

  async stop() {
    await Promise.all([...this.workers.values()].map((worker) => worker.stop()));
    this.workers.clear();
  }
}

export function reconnectDelay(attempt: number, random = Math.random()) {
  const exponentialDelay = Math.min(
    3_000 * 2 ** Math.max(0, attempt - 1),
    5 * 60_000,
  );
  return Math.round(exponentialDelay * (0.75 + random * 0.5));
}

export function buildAwayInstruction(awayContext: string) {
  const normalized = awayContext.trim();
  if (!normalized) {
    return "KONTEKS AFK: Pemilik nomor sedang tidak sempat membalas. Jangan mengarang lokasi, kegiatan, atau alasan tertentu.";
  }
  return `KONTEKS AFK YANG BOLEH DISAMPAIKAN: ${normalized}
Gunakan konteks ini hanya bila kontak menanyakan keberadaan, alasan, atau waktu pemilik tersedia.
Jangan mengarang lokasi, rencana, janji, atau kegiatan lain di luar konteks ini.
Sampaikan secara singkat dan natural; jangan memberi detail yang tidak tertulis.`;
}

export function buildTenantPrompt(
  persona: string,
  awayContext: string,
  knowledge: string,
) {
  return [
    persona.trim() && `PERSONA TAMBAHAN:\n${persona.trim()}`,
    buildAwayInstruction(awayContext),
    knowledge.trim() && `KNOWLEDGE BASE:\n${knowledge.trim()}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function normalizeJid(value: string) {
  if (/@(s\.whatsapp\.net|lid|g\.us)$/.test(value)) return value;
  const digits = value.replace(/\D/g, "");
  return digits ? `${digits}@s.whatsapp.net` : value;
}

function extractText(message: WAMessage) {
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
