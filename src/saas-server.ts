import { rm } from "node:fs/promises";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import path from "node:path";
import cookieParser from "cookie-parser";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { z } from "zod";
import { AuthError, AuthService, publicUser } from "./auth-service.js";
import type { TenantEncryption } from "./encryption.js";
import type { SaasConfig } from "./saas-config.js";
import type { TenantRepository } from "./tenant-repository.js";
import type { UserRecord } from "./tenant-types.js";
import { TenantWorkerManager, buildTenantPrompt } from "./tenant-worker.js";
import { GeminiApiError, GeminiClient } from "./gemini-client.js";
import { RateLimiter } from "./rate-limiter.js";
import { PushService } from "./push-service.js";

type AuthenticatedRequest = Request & { user?: UserRecord };
type SnapshotListener = (userId: string) => void;

export class SaasServer {
  private httpServer?: ReturnType<typeof createServer>;
  private readonly eventClients = new Map<string, Set<Response>>();
  private readonly loginAttempts = new Map<
    string,
    { count: number; resetAt: number }
  >();
  private workerManager!: TenantWorkerManager;
  private cleanupTimer?: ReturnType<typeof setInterval>;
  private readonly rateLimiter = new RateLimiter();
  private readonly pushService: PushService;
  private readonly startedAt = Date.now();
  private requestCount = 0;
  private errorCount = 0;

  constructor(
    private readonly repository: TenantRepository,
    private readonly auth: AuthService,
    private readonly encryption: TenantEncryption,
    private readonly config: SaasConfig,
  ) {
    this.pushService = new PushService(repository, config);
  }

  async start() {
    const app = express();
    app.disable("x-powered-by");
    app.set("trust proxy", 1);
    app.use((request, response, next) => {
      const requestId = request.header("x-request-id")?.slice(0, 100) || randomUUID();
      response.setHeader("x-request-id", requestId);
      const startedAt = Date.now();
      if (request.path.startsWith("/health")) {
        next();
        return;
      }
      this.requestCount += 1;
      response.on("finish", () => {
        if (response.statusCode >= 500) this.errorCount += 1;
        if (response.statusCode >= 400) {
          console.warn(
            JSON.stringify({
              requestId,
              method: request.method,
              path: request.path,
              status: response.statusCode,
              durationMs: Date.now() - startedAt,
            }),
          );
        }
      });
      next();
    });
    app.use(cookieParser());
    app.use(express.json({ limit: "1mb" }));

    app.get("/health", async (_request, response) => {
      await this.repository.health();
      response.json({ ok: true, service: "whatsapp-ai-chat-bot" });
    });

    app.use(["/api/auth/register", "/api/auth/login"], this.throttleLogin);
    app.post("/api/auth/register", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const input = z
          .object({
            email: z.string().trim().toLowerCase().email().max(254),
            password: z.string().min(12).max(256),
            displayName: z.string().trim().min(2).max(80),
          })
          .parse(request.body);
        const user = await this.auth.register(
          input.email,
          input.password,
          input.displayName,
        );
        await this.repository.audit(user.id, "user_registered", {}, request.ip);
        response.status(202).json({
          requiresVerification: true,
          email: user.email,
        });
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/auth/username-available", async (request, response, next) => {
      try {
        const displayName = z
          .string()
          .trim()
          .min(2)
          .max(80)
          .parse(request.query.username);
        response.json({
          available: await this.repository.isDisplayNameAvailable(displayName),
        });
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/auth/email-available", async (request, response, next) => {
      try {
        const email = z
          .string()
          .trim()
          .toLowerCase()
          .email()
          .max(254)
          .parse(request.query.email);
        response.json({
          available: !(await this.repository.findUserByEmail(email)),
        });
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/auth/login", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const input = z
          .object({
            email: z.string().trim().toLowerCase().email().max(254),
            password: z.string().min(1).max(256),
          })
          .parse(request.body);
        const user = await this.auth.login(input.email, input.password);
        await this.repository.audit(user.id, "user_login", {}, request.ip);
        response.json({ user: await this.auth.establishSession(response, user, request) });
      } catch (error) {
        next(error);
      }
    });

    app.use(
      ["/api/auth/verify-email", "/api/auth/resend-verification"],
      this.throttleLogin,
    );
    app.post("/api/auth/verify-email", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const input = z
          .object({
            email: z.string().trim().toLowerCase().email().max(254),
            code: z.string().regex(/^\d{6}$/),
          })
          .parse(request.body);
        const user = await this.auth.verifyEmail(input.email, input.code);
        await this.repository.audit(user.id, "email_verified", {}, request.ip);
        response.json({ user: await this.auth.establishSession(response, user, request) });
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/auth/resend-verification", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const { email } = z
          .object({ email: z.string().trim().toLowerCase().email().max(254) })
          .parse(request.body);
        await this.auth.resendVerification(email);
        response.status(202).json({ sent: true });
      } catch (error) {
        next(error);
      }
    });

    app.use(
      ["/api/auth/forgot-password", "/api/auth/reset-password"],
      this.throttleLogin,
    );
    app.post("/api/auth/forgot-password", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const { email } = z
          .object({ email: z.string().trim().toLowerCase().email().max(254) })
          .parse(request.body);
        await this.auth.requestPasswordReset(email);
        response.status(202).json({
          sent: true,
          message: "Jika email terdaftar, kode reset telah dikirim.",
        });
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/auth/reset-password", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const input = z
          .object({
            email: z.string().trim().toLowerCase().email().max(254),
            code: z.string().regex(/^\d{6}$/),
            password: z.string().min(12).max(256),
          })
          .parse(request.body);
        const userId = await this.auth.resetPassword(
          input.email,
          input.code,
          input.password,
        );
        await this.repository.audit(
          userId,
          "password_reset",
          { sessionsRevoked: true },
          request.ip,
        );
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/auth/logout", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        await this.auth.logout(request, response);
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/auth/google", (_request, response, next) => {
      try {
        response.redirect(this.auth.beginGoogleLogin(response));
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/auth/google/callback", async (request, response) => {
      try {
        const code = z.string().min(1).parse(request.query.code);
        const user = await this.auth.completeGoogleLogin(
          code,
          request,
          response,
        );
        await this.auth.establishSession(response, user, request);
        await this.repository.audit(user.id, "google_login", {}, request.ip);
        response.redirect(`${this.config.APP_URL}/dashboard`);
      } catch {
        response.redirect(`${this.config.APP_URL}/?authError=google`);
      }
    });

    app.use("/api", async (request, response, next) => {
      if (
        request.path.startsWith("/auth/register") ||
        request.path.startsWith("/auth/username-available") ||
        request.path.startsWith("/auth/email-available") ||
        request.path.startsWith("/auth/login") ||
        request.path.startsWith("/auth/verify-email") ||
        request.path.startsWith("/auth/resend-verification") ||
        request.path.startsWith("/auth/forgot-password") ||
        request.path.startsWith("/auth/reset-password") ||
        request.path.startsWith("/auth/google") ||
        request.path.startsWith("/auth/logout")
      ) {
        next();
        return;
      }
      const user = await this.auth.authenticate(request);
      if (!user) {
        response.status(401).json({ error: "Login diperlukan" });
        return;
      }
      (request as AuthenticatedRequest).user = user;
      next();
    });

    app.use(
      ["/api/whatsapp/pair", "/api/whatsapp/disconnect"],
      this.limit(12, 15 * 60 * 1000, "whatsapp"),
    );
    app.use(
      ["/api/settings", "/api/settings/api-key", "/api/settings/gemini-test"],
      this.limit(30, 15 * 60 * 1000, "settings"),
    );
    app.use(
      ["/api/privacy/message-history", "/api/account/export", "/api/account"],
      this.limit(10, 15 * 60 * 1000, "privacy"),
    );
    app.use(
      ["/api/admin/users", "/api/conversations"],
      this.limit(120, 60 * 1000, "dashboard"),
    );
    app.use(
      ["/api/playground", "/api/knowledge"],
      this.limit(60, 15 * 60 * 1000, "ai-tools"),
    );
    app.use(
      ["/api/ai-drafts", "/api/escalations", "/api/push/subscribe"],
      this.limit(120, 15 * 60 * 1000, "review"),
    );

    app.get("/api/auth/me", (request, response) => {
      const user = userOf(request);
      response.json({ user: publicUser(user, this.auth.isSuperAdmin(user)) });
    });

    app.get("/api/bootstrap", async (request, response, next) => {
      try {
        response.json(await this.snapshot(userOf(request).id));
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/conversations", async (request, response, next) => {
      try {
        const input = z
          .object({
            q: z.string().trim().max(120).default(""),
            mode: z.enum(["all", "ai", "human"]).default("all"),
            kind: z.enum(["all", "direct", "group"]).default("all"),
            sort: z.enum(["recent", "name"]).default("recent"),
            page: z.coerce.number().int().min(1).default(1),
            pageSize: z.coerce.number().int().min(5).max(50).default(10),
          })
          .parse(request.query);
        response.json(
          await this.repository.searchConversations(userOf(request).id, {
            query: input.q,
            mode: input.mode,
            kind: input.kind,
            sort: input.sort,
            page: input.page,
            pageSize: input.pageSize,
          }),
        );
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/events", async (request, response, next) => {
      try {
        const userId = userOf(request).id;
        response.setHeader("content-type", "text/event-stream");
        response.setHeader("cache-control", "no-cache, no-transform");
        response.setHeader("connection", "keep-alive");
        response.flushHeaders();
        const clients = this.eventClients.get(userId) ?? new Set<Response>();
        clients.add(response);
        this.eventClients.set(userId, clients);
        response.write(`data: ${JSON.stringify(await this.snapshot(userId))}\n\n`);
        const heartbeat = setInterval(() => response.write(": keepalive\n\n"), 25_000);
        request.on("close", () => {
          clearInterval(heartbeat);
          clients.delete(response);
          if (clients.size === 0) this.eventClients.delete(userId);
        });
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/whatsapp/pair", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        await this.workerManager.ensure(user.id);
        await this.repository.audit(user.id, "whatsapp_pair_started", {}, request.ip);
        response.json(await this.snapshot(user.id));
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/whatsapp/disconnect", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        await this.workerManager.logout(user.id);
        await rm(path.join(this.config.WHATSAPP_AUTH_DIR, user.id), {
          recursive: true,
          force: true,
        });
        await this.repository.setWhatsAppRuntime(user.id, {
          status: "disconnected",
          pairingQr: null,
          phoneJid: null,
          lastError: null,
        });
        await this.repository.audit(user.id, "whatsapp_disconnected", {}, request.ip);
        this.notify(user.id);
        response.json(await this.snapshot(user.id));
      } catch (error) {
        next(error);
      }
    });

    app.put("/api/settings", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const input = z
          .object({
            geminiApiKey: z.string().max(2048).optional(),
            geminiModel: z.string().trim().min(1).max(200).optional(),
            systemPrompt: z.string().max(8000).optional(),
            awayContext: z.string().max(2000).optional(),
            autoPauseOnHumanReply: z.boolean().optional(),
            allowGroups: z.boolean().optional(),
            messageDebounceMs: z.number().int().min(0).max(30_000).optional(),
            maxContextMessages: z.number().int().min(2).max(50).optional(),
            messageRetentionDays: z
              .union([
                z.literal(7),
                z.literal(30),
                z.literal(90),
                z.literal(365),
              ])
              .optional(),
            allowedJids: z
              .array(z.string().max(120))
              .max(200)
              .optional(),
            safeModeEnabled: z.boolean().optional(),
            timezone: z
              .string()
              .trim()
              .min(1)
              .max(80)
              .refine(validTimezone, "Timezone tidak valid")
              .optional(),
            scheduleEnabled: z.boolean().optional(),
            schedule: z
              .array(
                z.object({
                  day: z.number().int().min(0).max(6),
                  start: z.string().regex(/^\d{2}:\d{2}$/),
                  end: z.string().regex(/^\d{2}:\d{2}$/),
                }),
              )
              .max(21)
              .optional(),
            dailyAiRequestsLimit: z.number().int().min(1).max(100_000).optional(),
            dailyAiTokensLimit: z
              .number()
              .int()
              .min(1_000)
              .max(100_000_000)
              .optional(),
            defaultReplyMode: z.enum(["auto", "manual", "approval"]).optional(),
          })
          .strict()
          .parse(request.body);
        await this.repository.updateSettings(user.id, {
          geminiApiKeyEncrypted: input.geminiApiKey?.trim()
            ? this.encryption.encrypt(input.geminiApiKey.trim())
            : undefined,
          geminiModel: input.geminiModel,
          systemPrompt: input.systemPrompt,
          awayContext: input.awayContext,
          autoPauseOnHumanReply: input.autoPauseOnHumanReply,
          allowGroups: input.allowGroups,
          messageDebounceMs: input.messageDebounceMs,
          maxContextMessages: input.maxContextMessages,
          messageRetentionDays: input.messageRetentionDays,
          allowedJids: input.allowedJids,
          safeModeEnabled: input.safeModeEnabled,
          timezone: input.timezone,
          scheduleEnabled: input.scheduleEnabled,
          schedule: input.schedule,
          dailyAiRequestsLimit: input.dailyAiRequestsLimit,
          dailyAiTokensLimit: input.dailyAiTokensLimit,
          defaultReplyMode: input.defaultReplyMode,
        });
        await this.repository.audit(
          user.id,
          "settings_updated",
          { geminiKeyChanged: Boolean(input.geminiApiKey) },
          request.ip,
        );
        this.notify(user.id);
        response.json(await this.snapshot(user.id));
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/settings/gemini-test", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const input = z
          .object({
            geminiApiKey: z.string().max(2048).optional(),
            geminiModel: z.string().trim().min(1).max(200),
            systemPrompt: z.string().max(8000).optional(),
          })
          .strict()
          .parse(request.body);
        const settings = await this.repository.getSettings(user.id);
        const apiKey =
          input.geminiApiKey?.trim() ||
          (settings.geminiApiKeyEncrypted
            ? this.encryption.decrypt(settings.geminiApiKeyEncrypted)
            : "");
        if (!apiKey) {
          throw new AuthError(422, "Gemini API key belum dikonfigurasi");
        }
        const client = new GeminiClient({
          GEMINI_API_KEY: apiKey,
          GEMINI_MODEL: input.geminiModel,
          AI_SYSTEM_PROMPT: buildTenantPrompt(
            input.systemPrompt ?? settings.systemPrompt,
            settings.awayContext,
            "",
          ),
        });
        const result = await client.testConnection();
        const savedConfiguration =
          !input.geminiApiKey?.trim() &&
          input.geminiModel === settings.geminiModel;
        if (savedConfiguration) await this.repository.markGeminiTested(user.id);
        await this.repository.audit(user.id, "gemini_connection_tested", {
          model: input.geminiModel,
          latencyMs: result.latencyMs,
          savedConfiguration,
        }, request.ip);
        if (savedConfiguration) this.notify(user.id);
        response.json({
          ok: true,
          ...result,
          savedConfiguration,
        });
      } catch (error) {
        if (error instanceof GeminiApiError) {
          const message = {
            "invalid-key": "API key Gemini tidak valid atau tidak memiliki izin.",
            quota: "Quota Gemini habis atau batas request tercapai.",
            model: "Model Gemini tidak ditemukan atau belum tersedia.",
            timeout: "Pengujian Gemini timeout. Coba lagi.",
            provider: "Gemini sedang bermasalah. Coba lagi beberapa saat.",
            empty: "Gemini tidak mengembalikan balasan.",
          }[error.code];
          response.status(422).json({ error: message, code: error.code });
          return;
        }
        next(error);
      }
    });

    app.get("/api/knowledge", async (request, response, next) => {
      try {
        response.json({
          items: await this.repository.listKnowledgeDocuments(userOf(request).id),
        });
      } catch (error) {
        next(error);
      }
    });

    app.put("/api/knowledge", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const input = z
          .object({
            id: z.string().uuid().optional(),
            title: z.string().trim().min(1).max(120),
            content: z.string().trim().min(1).max(20_000),
            enabled: z.boolean().default(true),
          })
          .strict()
          .parse(request.body);
        const item = await this.repository.upsertKnowledgeDocument(user.id, input);
        await this.repository.audit(user.id, "knowledge_document_saved", {
          documentId: item.id,
          enabled: item.enabled,
        }, request.ip);
        this.notify(user.id);
        response.json({ item });
      } catch (error) {
        next(error);
      }
    });

    app.delete("/api/knowledge/:id", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const id = z.string().uuid().parse(request.params.id);
        await this.repository.deleteKnowledgeDocument(user.id, id);
        await this.repository.audit(user.id, "knowledge_document_deleted", {
          documentId: id,
        }, request.ip);
        this.notify(user.id);
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/playground", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const input = z
          .object({
            message: z.string().trim().min(1).max(4_000),
            geminiApiKey: z.string().max(2048).optional(),
            geminiModel: z.string().trim().min(1).max(200),
            systemPrompt: z.string().max(8_000),
          })
          .strict()
          .parse(request.body);
        const settings = await this.repository.getSettings(user.id);
        const key =
          input.geminiApiKey?.trim() ||
          (settings.geminiApiKeyEncrypted
            ? this.encryption.decrypt(settings.geminiApiKeyEncrypted)
            : "");
        if (!key) throw new AuthError(422, "Gemini API key belum dikonfigurasi");
        const knowledge = await this.repository.getKnowledgeContext(user.id);
        const client = new GeminiClient({
          GEMINI_API_KEY: key,
          GEMINI_MODEL: input.geminiModel,
          AI_SYSTEM_PROMPT: buildTenantPrompt(
            input.systemPrompt,
            settings.awayContext,
            knowledge,
          ),
        });
        const startedAt = Date.now();
        const reply = await client.reply("playground@s.whatsapp.net", [
          { role: "contact", text: input.message, timestamp: Date.now() },
        ]);
        response.json({
          reply,
          latencyMs: Date.now() - startedAt,
          usage: client.lastUsage,
        });
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/conversations/:jid/messages", async (request, response, next) => {
      try {
        const jid = request.params.jid;
        if (!validJid(jid)) throw new AuthError(400, "JID WhatsApp tidak valid");
        response.json({
          items: await this.repository.listConversationMessages(
            userOf(request).id,
            jid,
          ),
        });
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/conversations/:jid/messages", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const jid = request.params.jid;
        if (!validJid(jid)) throw new AuthError(400, "JID WhatsApp tidak valid");
        const { text } = z
          .object({ text: z.string().trim().min(1).max(4_000) })
          .parse(request.body);
        await this.workerManager.sendManualMessage(user.id, jid, text);
        await this.repository.clearReview(user.id, jid);
        await this.repository.resolveConversationEscalations(user.id, jid);
        await this.repository.audit(user.id, "manual_message_sent", { jid }, request.ip);
        this.notify(user.id);
        response.json(await this.snapshot(user.id));
      } catch (error) {
        next(error);
      }
    });

    app.put("/api/conversations/:jid/rule", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const jid = request.params.jid;
        if (!validJid(jid)) throw new AuthError(400, "JID WhatsApp tidak valid");
        const input = z.object({
          replyMode: z.enum(["inherit", "auto", "manual", "approval"]),
          customPersona: z.string().max(8_000).nullable(),
          knowledgeDocumentIds: z.array(z.string().uuid()).max(50),
          replyIntervalSeconds: z.number().int().min(0).max(86_400),
        }).strict().parse(request.body);
        await this.repository.updateConversationRule(user.id, jid, input);
        await this.repository.audit(user.id, "contact_rule_updated", {
          jid,
          replyMode: input.replyMode,
          knowledgeDocumentCount: input.knowledgeDocumentIds.length,
        }, request.ip);
        this.notify(user.id);
        response.json(await this.snapshot(user.id));
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/conversations/:jid/diagnostic", async (request, response, next) => {
      try {
        const jid = request.params.jid;
        if (!validJid(jid)) throw new AuthError(400, "JID WhatsApp tidak valid");
        const userId = userOf(request).id;
        response.json({
          current: await this.repository.getAiDecision(userId, jid),
          rule: await this.repository.getConversationRule(userId, jid),
        });
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/ai-drafts", async (request, response, next) => {
      try {
        response.json({ items: await this.repository.listDrafts(userOf(request).id) });
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/ai-drafts/:id/resolve", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const id = z.string().uuid().parse(request.params.id);
        const { action, body } = z.object({
          action: z.enum(["approve", "reject"]),
          body: z.string().max(4_000).optional(),
        }).strict().parse(request.body);
        const draft = await this.repository.resolveDraft(
          user.id,
          id,
          action === "approve" ? "approved" : "rejected",
        );
        if (!draft) {
          response.status(409).json({ error: "Draft tidak lagi tersedia" });
          return;
        }
        if (action === "approve") {
          const message = body?.trim() || draft.body;
          await this.workerManager.sendApprovedDraft(user.id, draft.jid, message);
        } else {
          await this.repository.recordAiDecision(
            user.id,
            draft.jid,
            "approval-rejected",
            { draftId: id },
          );
        }
        await this.repository.resolveConversationEscalations(user.id, draft.jid);
        await this.repository.audit(user.id, "ai_draft_resolved", {
          draftId: id,
          action,
        }, request.ip);
        this.notify(user.id);
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/escalations", async (request, response, next) => {
      try {
        response.json({
          items: await this.repository.listEscalations(userOf(request).id),
        });
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/escalations/:id/resolve", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const { status } = z.object({
          status: z.enum(["handled", "ignored"]),
        }).parse(request.body);
        await this.repository.resolveEscalation(
          user.id,
          z.string().uuid().parse(request.params.id),
          status,
        );
        this.notify(user.id);
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/push/key", (_request, response) => {
      response.json({
        enabled: this.pushService.enabled,
        publicKey: this.config.VAPID_PUBLIC_KEY ?? null,
      });
    });

    app.post("/api/push/subscribe", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        if (!this.pushService.enabled) {
          response.status(503).json({ error: "Web Push belum dikonfigurasi" });
          return;
        }
        const subscription = z.object({
          endpoint: z.string().url(),
          keys: z.object({
            p256dh: z.string().min(1),
            auth: z.string().min(1),
          }),
        }).strict().parse(request.body);
        await this.repository.savePushSubscription(userOf(request).id, {
          endpoint: subscription.endpoint,
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
          userAgent: request.header("user-agent"),
        });
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.delete("/api/push/subscribe", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const { endpoint } = z.object({ endpoint: z.string().url() }).parse(request.body);
        await this.repository.deletePushSubscription(userOf(request).id, endpoint);
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/notifications", async (request, response, next) => {
      try {
        response.json({
          items: await this.repository.listNotifications(userOf(request).id),
        });
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/notifications/:id/read", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        await this.repository.markNotificationRead(
          user.id,
          z.string().uuid().parse(request.params.id),
        );
        this.notify(user.id);
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/account/sessions", async (request, response, next) => {
      try {
        const user = userOf(request);
        response.json({
          items: await this.repository.listSessions(
            user.id,
            this.auth.currentSessionHash(request),
          ),
        });
      } catch (error) {
        next(error);
      }
    });

    app.delete("/api/account/sessions/:id", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const id = z.string().uuid().parse(request.params.id);
        await this.repository.revokeSession(userOf(request).id, id);
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.put("/api/account/profile", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const input = z
          .object({
            displayName: z.string().trim().min(2).max(80).optional(),
            avatar: z
              .string()
              .max(450_000)
              .nullable()
              .optional()
              .refine(
                (value) =>
                  value === null ||
                  value === undefined ||
                  /^preset-[a-z0-9-]+$/.test(value) ||
                  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value),
                "Avatar format is not supported",
              ),
          })
          .strict()
          .parse(request.body);
        if (
          input.displayName &&
          !(await this.repository.isDisplayNameAvailableFor(
            input.displayName,
            user.id,
          ))
        ) {
          response.status(409).json({ error: "Username is already in use" });
          return;
        }
        await this.repository.updateProfile(user.id, input);
        await this.repository.audit(
          user.id,
          "profile_updated",
          {
            displayNameChanged: Boolean(input.displayName),
            avatarChanged: input.avatar !== undefined,
          },
          request.ip,
        );
        const updated = await this.repository.findUserById(user.id);
        if (!updated) throw new Error("User disappeared during profile update");
        response.json({ user: publicUser(updated, this.auth.isSuperAdmin(updated)) });
      } catch (error) {
        next(error);
      }
    });

    app.put("/api/account/password", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const input = z
          .object({
            currentPassword: z.string().min(1).max(256),
            newPassword: z.string().min(12).max(256),
          })
          .parse(request.body);
        await this.auth.changePassword(
          user,
          input.currentPassword,
          input.newPassword,
        );
        await this.repository.audit(
          user.id,
          "password_changed",
          { sessionsRevoked: true },
          request.ip,
        );
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/account/email-change", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const { email } = z
          .object({ email: z.string().trim().toLowerCase().email().max(254) })
          .parse(request.body);
        await this.auth.requestEmailChange(user, email);
        await this.repository.audit(
          user.id,
          "email_change_requested",
          { pendingEmail: email },
          request.ip,
        );
        response.status(202).json({ pendingEmail: email });
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/account/email-change/confirm", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const { code } = z
          .object({ code: z.string().regex(/^\d{6}$/) })
          .parse(request.body);
        await this.auth.confirmEmailChange(user, code);
        await this.repository.audit(
          user.id,
          "email_changed",
          {},
          request.ip,
        );
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.delete("/api/settings/api-key", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        await this.repository.clearGeminiKey(user.id);
        await this.repository.audit(user.id, "gemini_key_deleted", {}, request.ip);
        this.notify(user.id);
        response.json(await this.snapshot(user.id));
      } catch (error) {
        next(error);
      }
    });

    app.delete("/api/privacy/message-history", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const deletedMessages = await this.repository.clearMessageHistory(user.id);
        await this.repository.audit(
          user.id,
          "message_history_deleted",
          { deletedMessages },
          request.ip,
        );
        this.notify(user.id);
        response.json(await this.snapshot(user.id));
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/account/export", async (request, response, next) => {
      try {
        const user = userOf(request);
        await this.repository.audit(user.id, "account_data_exported", {}, request.ip);
        response.setHeader(
          "content-disposition",
          `attachment; filename="wabot-export-${user.id}.json"`,
        );
        response.json(await this.repository.exportTenantData(user.id));
      } catch (error) {
        next(error);
      }
    });

    app.delete("/api/account", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        if (this.auth.isSuperAdmin(user)) {
          response.status(400).json({
            error: "Akun Super Admin tidak dapat dihapus dari menu akun",
          });
          return;
        }
        z.object({ confirm: z.literal(true) }).parse(request.body);
        await this.workerManager.logout(user.id);
        await rm(path.join(this.config.WHATSAPP_AUTH_DIR, user.id), {
          recursive: true,
          force: true,
        });
        await this.repository.deleteUser(user.id);
        await this.auth.logout(request, response);
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/takeover", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const { enabled } = z.object({ enabled: z.boolean() }).parse(request.body);
        await this.repository.setGlobalAi(user.id, enabled);
        await this.repository.audit(
          user.id,
          "global_takeover_changed",
          { enabled },
          request.ip,
        );
        this.notify(user.id);
        response.json(await this.snapshot(user.id));
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/chats/:jid", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const user = userOf(request);
        const jid = request.params.jid;
        if (!validJid(jid)) {
          response.status(400).json({ error: "JID WhatsApp tidak valid" });
          return;
        }
        const { enabled } = z.object({ enabled: z.boolean() }).parse(request.body);
        await this.repository.setConversationMode(user.id, jid, enabled);
        await this.repository.audit(
          user.id,
          "chat_takeover_changed",
          { jid, enabled },
          request.ip,
        );
        this.notify(user.id);
        response.json(await this.snapshot(user.id));
      } catch (error) {
        next(error);
      }
    });

    app.get("/api/admin/overview", async (request, response, next) => {
      try {
        this.assertAdmin(request);
        const [overview, users, activity, traffic] = await Promise.all([
          this.repository.getAdminOverview(),
          this.repository.listAdminUsers(),
          this.repository.listAdminActivity(80),
          this.repository.getAdminTraffic(),
        ]);
        const memory = process.memoryUsage();
        response.json({
          overview: {
            ...overview,
            uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
            requestCount: this.requestCount,
            errorCount: this.errorCount,
            memoryMb: Math.round(memory.rss / 1024 / 1024),
            activeWorkers: this.workerManager.activeCount(),
            database: "healthy",
          },
          users,
          activity,
          traffic,
        });
      } catch (error) {
        next(error);
      }
    });

    app.post("/api/admin/users/:userId/action", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const admin = this.assertAdmin(request);
        const userId = z.string().uuid().parse(request.params.userId);
        const input = z
          .object({
            action: z.enum(["suspend", "activate", "pause-ai", "revoke-sessions"]),
          })
          .parse(request.body);
        const target = await this.repository.findUserById(userId);
        if (!target) {
          response.status(404).json({ error: "User tidak ditemukan" });
          return;
        }
        if (target.id === admin.id && input.action === "suspend") {
          response.status(400).json({ error: "Super admin tidak dapat menonaktifkan dirinya sendiri" });
          return;
        }

        if (input.action === "suspend") {
          await this.repository.setUserSuspended(userId, true);
          await this.workerManager.logout(userId);
          await this.repository.setWhatsAppRuntime(userId, {
            status: "disconnected",
            pairingQr: null,
            phoneJid: null,
            lastError: "Workspace dinonaktifkan oleh administrator",
          });
        } else if (input.action === "activate") {
          await this.repository.setUserSuspended(userId, false);
        } else if (input.action === "pause-ai") {
          await this.repository.setGlobalAi(userId, false);
        } else {
          await this.repository.revokeUserSessions(userId);
        }

        await this.repository.audit(
          admin.id,
          "admin_user_action",
          { targetUserId: userId, action: input.action },
          request.ip,
        );
        this.notify(userId);
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.delete("/api/admin/users/:userId", async (request, response, next) => {
      try {
        this.assertBrowserOrigin(request);
        const admin = this.assertAdmin(request);
        const userId = z.string().uuid().parse(request.params.userId);
        if (userId === admin.id) {
          response.status(400).json({
            error: "Super admin tidak dapat menghapus akunnya sendiri",
          });
          return;
        }
        const target = await this.repository.findUserById(userId);
        if (!target) {
          response.status(404).json({ error: "User tidak ditemukan" });
          return;
        }

        await this.workerManager.logout(userId);
        await rm(path.join(this.config.WHATSAPP_AUTH_DIR, userId), {
          recursive: true,
          force: true,
        });
        await this.repository.audit(
          admin.id,
          "admin_user_deleted",
          {
            targetUserId: target.id,
            targetEmail: target.email,
            targetDisplayName: target.displayName,
          },
          request.ip,
        );
        await this.repository.deleteUser(userId);
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    });

    app.use(express.static(path.resolve("dist/client")));
    app.use((_request, response) => {
      response.sendFile(path.resolve("dist/client/index.html"));
    });
    app.use(
      (
        error: unknown,
        _request: Request,
        response: Response,
        _next: NextFunction,
      ) => {
        if (
          typeof error === "object" &&
          error !== null &&
          "type" in error &&
          error.type === "entity.parse.failed"
        ) {
          response.status(400).json({ error: "Body JSON tidak valid" });
          return;
        }
        if (error instanceof z.ZodError) {
          response.status(400).json({ error: "Input tidak valid", issues: error.issues });
          return;
        }
        if (error instanceof AuthError) {
          response.status(error.status).json({ error: error.message });
          return;
        }
        if (error instanceof GeminiApiError) {
          response.status(422).json({
            error: error.message,
            code: error.code,
          });
          return;
        }
        if (isUniqueViolation(error)) {
          const constraint = (
            typeof error === "object" &&
            error !== null &&
            "constraint" in error
          )
            ? String(error.constraint)
            : "";
          if (constraint === "users_display_name_unique_idx") {
            response.status(409).json({ error: "Username sudah digunakan" });
            return;
          }
          response.status(409).json({ error: "Data sudah digunakan" });
          return;
        }
        console.error(error);
        response.status(500).json({
          error: "Terjadi kesalahan server",
          requestId: response.getHeader("x-request-id"),
        });
      },
    );

    this.workerManager = new TenantWorkerManager(
      this.repository,
      this.encryption,
      this.config,
      ((userId) => this.notify(userId)) as SnapshotListener,
    );
    if (this.config.START_WHATSAPP_WORKERS) {
      await this.workerManager.startExisting();
    }
    await this.runDataCleanup();
    this.cleanupTimer = setInterval(
      () => {
        this.rateLimiter.cleanup();
        void this.runDataCleanup();
      },
      60 * 60 * 1000,
    );
    this.cleanupTimer.unref();

    const server = createServer(app);
    this.httpServer = server;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.config.PORT, this.config.HOST, resolve);
    });
  }

  async stop() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    for (const clients of this.eventClients.values()) {
      for (const client of clients) client.end();
    }
    await this.workerManager?.stop();
    if (!this.httpServer) return;
    await new Promise<void>((resolve) =>
      this.httpServer?.close(() => resolve()),
    );
  }

  private async snapshot(userId: string) {
    const [settings, runtime, conversations, activity, notifications, usage] =
      await Promise.all([
      this.repository.getSettings(userId),
      this.repository.getWhatsAppRuntime(userId),
      this.repository.listConversations(userId),
      this.repository.listTenantActivity(userId),
      this.repository.listNotifications(userId),
      this.repository.getAiUsage(userId),
      ]);
    return {
      settings: {
        geminiKeyConfigured: Boolean(settings.geminiApiKeyEncrypted),
        geminiModel: settings.geminiModel,
        systemPrompt: settings.systemPrompt,
        awayContext: settings.awayContext,
        globalAiEnabled: settings.globalAiEnabled,
        autoPauseOnHumanReply: settings.autoPauseOnHumanReply,
        allowGroups: settings.allowGroups,
        messageDebounceMs: settings.messageDebounceMs,
        maxContextMessages: settings.maxContextMessages,
        messageRetentionDays: settings.messageRetentionDays,
        allowedJids: settings.allowedJids,
        geminiLastTestedAt: settings.geminiLastTestedAt,
        safeModeEnabled: settings.safeModeEnabled,
        timezone: settings.timezone,
        scheduleEnabled: settings.scheduleEnabled,
        schedule: settings.schedule,
        dailyAiRequestsLimit: settings.dailyAiRequestsLimit,
        dailyAiTokensLimit: settings.dailyAiTokensLimit,
        defaultReplyMode: settings.defaultReplyMode,
      },
      runtime,
      conversations,
      activity,
      notifications,
      usage,
    };
  }

  private notify(userId: string) {
    const clients = this.eventClients.get(userId);
    void this.snapshot(userId)
      .then((snapshot) => {
        if (clients?.size) {
          const payload = `data: ${JSON.stringify(snapshot)}\n\n`;
          for (const client of clients) client.write(payload);
        }
        void this.sendLatestPush(userId, snapshot.notifications);
      })
      .catch((error) => console.error("Failed to publish tenant snapshot", error));
  }

  private readonly sentPushNotifications = new Set<string>();

  private async sendLatestPush(
    userId: string,
    notifications: Array<{ id: string; readAt: string | null; title: string; body: string }>,
  ) {
    const latest = notifications.find((item) => !item.readAt);
    if (!latest || this.sentPushNotifications.has(latest.id)) return;
    this.sentPushNotifications.add(latest.id);
    try {
      await this.pushService.notify(userId, {
        title: latest.title,
        body: latest.body,
        url: `${this.config.APP_URL}/dashboard#conversations`,
      });
    } catch (error) {
      this.sentPushNotifications.delete(latest.id);
      console.error("Failed to send Web Push notification", error);
    }
  }

  private async runDataCleanup() {
    try {
      await this.repository.cleanupExpiredData();
    } catch (error) {
      console.error("Failed to clean up expired tenant data", error);
    }
  }

  private assertBrowserOrigin(request: Request) {
    const origin = request.header("origin");
    if (!origin) return;
    if (new URL(origin).origin !== new URL(this.config.APP_URL).origin) {
      throw new AuthError(403, "Origin tidak diizinkan");
    }
  }

  private assertAdmin(request: Request) {
    const user = userOf(request);
    if (!this.auth.isSuperAdmin(user) || user.isSuspended) {
      throw new AuthError(403, "Akses super admin diperlukan");
    }
    return user;
  }

  private limit(
    maximum: number,
    windowMs: number,
    scope: string,
  ) {
    return (request: Request, response: Response, next: NextFunction) => {
      const identity =
        (request as AuthenticatedRequest).user?.id ?? request.ip ?? "unknown";
      const result = this.rateLimiter.consume(
        `${scope}:${identity}`,
        maximum,
        windowMs,
      );
      if (result.allowed) {
        next();
        return;
      }
      response.setHeader("retry-after", String(result.retryAfter));
      void this.repository.recordRateLimitEvent(
        (request as AuthenticatedRequest).user?.id ?? null,
        scope,
      ).catch(() => undefined);
      response.status(429).json({
        error: "Terlalu banyak permintaan. Coba lagi nanti.",
      });
    };
  }

  private readonly throttleLogin = (
    request: Request,
    response: Response,
    next: NextFunction,
  ) => {
    const key = request.ip ?? "unknown";
    const now = Date.now();
    const current = this.loginAttempts.get(key);
    if (!current || current.resetAt <= now) {
      this.loginAttempts.set(key, {
        count: 1,
        resetAt: now + 15 * 60 * 1000,
      });
      next();
      return;
    }
    current.count += 1;
    if (current.count > 10) {
      response.setHeader(
        "retry-after",
        Math.ceil((current.resetAt - now) / 1000),
      );
      response
        .status(429)
        .json({ error: "Terlalu banyak percobaan. Coba lagi nanti." });
      return;
    }
    next();
  };
}

function userOf(request: Request) {
  const user = (request as AuthenticatedRequest).user;
  if (!user) throw new AuthError(401, "Login diperlukan");
  return user;
}

function validJid(value: string) {
  return /^[A-Za-z0-9_.-]+@(s\.whatsapp\.net|lid|g\.us)$/.test(value);
}

function isUniqueViolation(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
}

function validTimezone(value: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
