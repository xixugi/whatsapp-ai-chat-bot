import type { Pool } from "pg";
import type {
  TenantActivity,
  TenantConversation,
  TenantNotification,
  KnowledgeDocument,
  TenantSettings,
  UserRecord,
  WhatsAppRuntime,
} from "./tenant-types.js";

export class TenantRepository {
  constructor(private readonly pool: Pool) {}

  async createUser(email: string, displayName: string, passwordHash: string) {
    const result = await this.pool.query<UserRecord>(
      `INSERT INTO users(email, display_name, password_hash, email_verified)
       VALUES ($1, $2, $3, false)
       RETURNING id, email, display_name AS "displayName",
         password_hash AS "passwordHash", google_sub AS "googleSub",
         is_suspended AS "isSuspended", email_verified AS "emailVerified",
         avatar, pending_email AS "pendingEmail"`,
      [email.toLowerCase(), displayName.trim(), passwordHash],
    );
    const user = result.rows[0];
    if (!user) throw new Error("Failed to create user");
    await this.initializeTenant(user.id);
    return user;
  }

  async findUserByEmail(email: string) {
    const result = await this.pool.query<UserRecord>(
      `SELECT id, email, display_name AS "displayName",
        password_hash AS "passwordHash", google_sub AS "googleSub",
        is_suspended AS "isSuspended", email_verified AS "emailVerified",
        avatar, pending_email AS "pendingEmail"
       FROM users WHERE email = $1`,
      [email.toLowerCase()],
    );
    return result.rows[0] ?? null;
  }

  async isDisplayNameAvailable(displayName: string) {
    const result = await this.pool.query<{ exists: boolean }>(
      `SELECT EXISTS(
        SELECT 1 FROM users WHERE lower(btrim(display_name))=lower(btrim($1))
      ) AS exists`,
      [displayName],
    );
    return !result.rows[0]?.exists;
  }

  async isDisplayNameAvailableFor(displayName: string, userId: string) {
    const result = await this.pool.query<{ exists: boolean }>(
      `SELECT EXISTS(
        SELECT 1 FROM users
        WHERE lower(btrim(display_name))=lower(btrim($1)) AND id<>$2
      ) AS exists`,
      [displayName, userId],
    );
    return !result.rows[0]?.exists;
  }

  async findUserById(id: string) {
    const result = await this.pool.query<UserRecord>(
      `SELECT id, email, display_name AS "displayName",
        password_hash AS "passwordHash", google_sub AS "googleSub",
        is_suspended AS "isSuspended", email_verified AS "emailVerified",
        avatar, pending_email AS "pendingEmail"
       FROM users WHERE id = $1`,
      [id],
    );
    return result.rows[0] ?? null;
  }

  async upsertGoogleUser(email: string, displayName: string, googleSub: string) {
    const existing = await this.findUserByEmail(email);
    let uniqueDisplayName = displayName.trim();
    if (
      !existing &&
      !(await this.isDisplayNameAvailable(uniqueDisplayName))
    ) {
      uniqueDisplayName = `${uniqueDisplayName.slice(0, 70)}-${googleSub.slice(-8)}`;
    }
    const result = await this.pool.query<UserRecord>(
      `INSERT INTO users(email, display_name, google_sub, email_verified)
       VALUES ($1, $2, $3, true)
       ON CONFLICT (email) DO UPDATE
         SET google_sub = EXCLUDED.google_sub,
             email_verified = true,
             updated_at = now()
       RETURNING id, email, display_name AS "displayName",
         password_hash AS "passwordHash", google_sub AS "googleSub",
         is_suspended AS "isSuspended", email_verified AS "emailVerified",
         avatar, pending_email AS "pendingEmail"`,
      [email.toLowerCase(), uniqueDisplayName, googleSub],
    );
    const user = result.rows[0];
    if (!user) throw new Error("Failed to authenticate Google user");
    await this.initializeTenant(user.id);
    return user;
  }

  async createSession(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
    userAgent?: string,
    ipAddress?: string,
  ) {
    const result = await this.pool.query<{ id: string }>(
      `INSERT INTO login_sessions(
        user_id, token_hash, expires_at, user_agent, ip_address
       )
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [userId, tokenHash, expiresAt, userAgent ?? null, ipAddress ?? null],
    );
    return result.rows[0]?.id;
  }

  async findSessionUser(tokenHash: string) {
    const result = await this.pool.query<UserRecord>(
      `SELECT u.id, u.email, u.display_name AS "displayName",
        u.password_hash AS "passwordHash", u.google_sub AS "googleSub",
        u.is_suspended AS "isSuspended", u.email_verified AS "emailVerified",
        u.avatar, u.pending_email AS "pendingEmail"
       FROM login_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()
         AND u.is_suspended = false
         AND u.email_verified = true`,
      [tokenHash],
    );
    return result.rows[0] ?? null;
  }

  deleteSession(tokenHash: string) {
    return this.pool.query("DELETE FROM login_sessions WHERE token_hash = $1", [
      tokenHash,
    ]);
  }

  async updateProfile(
    userId: string,
    values: { displayName?: string; avatar?: string | null },
  ) {
    await this.pool.query(
      `UPDATE users SET
        display_name=COALESCE($2, display_name),
        avatar=COALESCE($3, avatar),
        updated_at=now()
       WHERE id=$1`,
      [userId, values.displayName, values.avatar],
    );
  }

  async updatePassword(userId: string, passwordHash: string, revokeSessions: boolean) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE users SET password_hash=$2, updated_at=now() WHERE id=$1",
        [userId, passwordHash],
      );
      if (revokeSessions) {
        await client.query("DELETE FROM login_sessions WHERE user_id=$1", [userId]);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async setPendingEmail(userId: string, email: string) {
    await this.pool.query(
      "UPDATE users SET pending_email=NULLIF(lower($2), ''), updated_at=now() WHERE id=$1",
      [userId, email],
    );
  }

  async confirmEmailChange(userId: string, codeHash: string) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query<{
        pendingEmail: string | null;
        expectedHash: string;
        expiresAt: Date;
        attempts: number;
      }>(
        `SELECT u.pending_email AS "pendingEmail",
          v.code_hash AS "expectedHash", v.expires_at AS "expiresAt", v.attempts
         FROM users u
         JOIN email_verifications v ON v.user_id=u.id
         WHERE u.id=$1
         FOR UPDATE`,
        [userId],
      );
      const record = result.rows[0];
      if (!record?.pendingEmail) {
        await client.query("ROLLBACK");
        return { status: "invalid" as const };
      }
      if (record.attempts >= 5 || record.expiresAt.getTime() < Date.now()) {
        await client.query("DELETE FROM email_verifications WHERE user_id=$1", [userId]);
        await client.query("COMMIT");
        return { status: "expired" as const };
      }
      if (record.expectedHash !== codeHash) {
        await client.query("UPDATE email_verifications SET attempts=attempts+1 WHERE user_id=$1", [userId]);
        await client.query("COMMIT");
        return { status: "invalid" as const };
      }
      await client.query(
        "UPDATE users SET email=pending_email, pending_email=NULL, updated_at=now() WHERE id=$1",
        [userId],
      );
      await client.query("DELETE FROM email_verifications WHERE user_id=$1", [userId]);
      await client.query("COMMIT");
      return { status: "verified" as const };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async createEmailVerification(userId: string, codeHash: string, expiresAt: Date) {
    const existing = await this.pool.query<{ sentAt: string }>(
      `SELECT sent_at::text AS "sentAt"
       FROM email_verifications WHERE user_id=$1`,
      [userId],
    );
    const sentAt = existing.rows[0]?.sentAt;
    if (sentAt && Date.now() - new Date(sentAt).getTime() < 60_000) {
      const remaining = Math.ceil((60_000 - (Date.now() - new Date(sentAt).getTime())) / 1000);
      return { throttled: true, retryAfter: remaining };
    }
    await this.pool.query(
      `INSERT INTO email_verifications(user_id, code_hash, expires_at, attempts, sent_at)
       VALUES ($1, $2, $3, 0, now())
       ON CONFLICT (user_id) DO UPDATE SET
         code_hash=EXCLUDED.code_hash,
         expires_at=EXCLUDED.expires_at,
         attempts=0,
         sent_at=now()`,
      [userId, codeHash, expiresAt],
    );
    return { throttled: false, retryAfter: 0 };
  }

  async verifyEmailCode(email: string, codeHash: string) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query<UserRecord & {
        expectedHash: string;
        expiresAt: Date;
        attempts: number;
      }>(
        `SELECT u.id, u.email, u.display_name AS "displayName",
          u.password_hash AS "passwordHash", u.google_sub AS "googleSub",
          u.is_suspended AS "isSuspended", u.email_verified AS "emailVerified",
          v.code_hash AS "expectedHash", v.expires_at AS "expiresAt",
          v.attempts
         FROM users u
         JOIN email_verifications v ON v.user_id=u.id
         WHERE lower(u.email)=lower($1)
         FOR UPDATE`,
        [email],
      );
      const record = result.rows[0];
      if (!record) {
        await client.query("ROLLBACK");
        return { status: "missing" as const };
      }
      if (record.attempts >= 5 || record.expiresAt.getTime() < Date.now()) {
        await client.query("DELETE FROM email_verifications WHERE user_id=$1", [record.id]);
        await client.query("COMMIT");
        return { status: "expired" as const };
      }
      if (record.expectedHash !== codeHash) {
        await client.query(
          "UPDATE email_verifications SET attempts=attempts+1 WHERE user_id=$1",
          [record.id],
        );
        await client.query("COMMIT");
        return { status: "invalid" as const };
      }
      await client.query(
        "UPDATE users SET email_verified=true, updated_at=now() WHERE id=$1",
        [record.id],
      );
      await client.query("DELETE FROM email_verifications WHERE user_id=$1", [record.id]);
      await client.query("COMMIT");
      return {
        status: "verified" as const,
        user: { ...record, emailVerified: true },
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteUnverifiedUser(userId: string) {
    await this.pool.query(
      "DELETE FROM users WHERE id=$1 AND email_verified=false",
      [userId],
    );
  }

  async createPasswordReset(userId: string, codeHash: string, expiresAt: Date) {
    const existing = await this.pool.query<{ sentAt: string }>(
      `SELECT sent_at::text AS "sentAt" FROM password_resets WHERE user_id=$1`,
      [userId],
    );
    const sentAt = existing.rows[0]?.sentAt;
    if (sentAt && Date.now() - new Date(sentAt).getTime() < 60_000) {
      return {
        throttled: true,
        retryAfter: Math.ceil(
          (60_000 - (Date.now() - new Date(sentAt).getTime())) / 1000,
        ),
      };
    }
    await this.pool.query(
      `INSERT INTO password_resets(user_id, code_hash, expires_at, attempts, sent_at)
       VALUES ($1, $2, $3, 0, now())
       ON CONFLICT (user_id) DO UPDATE SET
         code_hash=EXCLUDED.code_hash,
         expires_at=EXCLUDED.expires_at,
         attempts=0,
         sent_at=now()`,
      [userId, codeHash, expiresAt],
    );
    return { throttled: false, retryAfter: 0 };
  }

  async resetPassword(email: string, codeHash: string, passwordHash: string) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query<{
        userId: string;
        expectedHash: string;
        expiresAt: Date;
        attempts: number;
      }>(
        `SELECT u.id AS "userId", r.code_hash AS "expectedHash",
          r.expires_at AS "expiresAt", r.attempts
         FROM users u
         JOIN password_resets r ON r.user_id=u.id
         WHERE lower(u.email)=lower($1)
           AND u.email_verified=true
           AND u.is_suspended=false
           AND u.password_hash IS NOT NULL
         FOR UPDATE`,
        [email],
      );
      const record = result.rows[0];
      if (!record) {
        await client.query("ROLLBACK");
        return { status: "invalid" as const };
      }
      if (record.attempts >= 5 || record.expiresAt.getTime() < Date.now()) {
        await client.query("DELETE FROM password_resets WHERE user_id=$1", [record.userId]);
        await client.query("COMMIT");
        return { status: "expired" as const };
      }
      if (record.expectedHash !== codeHash) {
        await client.query(
          "UPDATE password_resets SET attempts=attempts+1 WHERE user_id=$1",
          [record.userId],
        );
        await client.query("COMMIT");
        return { status: "invalid" as const };
      }
      await client.query(
        "UPDATE users SET password_hash=$2, updated_at=now() WHERE id=$1",
        [record.userId, passwordHash],
      );
      await client.query("DELETE FROM password_resets WHERE user_id=$1", [record.userId]);
      await client.query("DELETE FROM login_sessions WHERE user_id=$1", [record.userId]);
      await client.query("COMMIT");
      return { status: "reset" as const, userId: record.userId };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async getSettings(userId: string): Promise<TenantSettings> {
    await this.initializeTenant(userId);
    const result = await this.pool.query<TenantSettings>(
      `SELECT gemini_api_key_encrypted AS "geminiApiKeyEncrypted",
        gemini_model AS "geminiModel", system_prompt AS "systemPrompt",
        away_context AS "awayContext",
        default_reply_mode AS "defaultReplyMode",
        global_ai_enabled AS "globalAiEnabled",
        auto_pause_on_human_reply AS "autoPauseOnHumanReply",
        allow_groups AS "allowGroups",
        message_debounce_ms AS "messageDebounceMs",
        max_context_messages AS "maxContextMessages",
        message_retention_days AS "messageRetentionDays",
        allowed_jids AS "allowedJids",
        gemini_last_tested_at::text AS "geminiLastTestedAt",
        safe_mode_enabled AS "safeModeEnabled",
        timezone,
        schedule_enabled AS "scheduleEnabled",
        schedule,
        daily_ai_requests_limit AS "dailyAiRequestsLimit",
        daily_ai_tokens_limit AS "dailyAiTokensLimit"
       FROM tenant_settings WHERE user_id = $1`,
      [userId],
    );
    const settings = result.rows[0];
    if (!settings) throw new Error("Tenant settings not found");
    return settings;
  }

  updateSettings(
    userId: string,
    values: {
      geminiApiKeyEncrypted?: string | null;
      geminiModel?: string;
      systemPrompt?: string;
      awayContext?: string;
      defaultReplyMode?: "auto" | "manual" | "approval";
      globalAiEnabled?: boolean;
      autoPauseOnHumanReply?: boolean;
      allowGroups?: boolean;
      messageDebounceMs?: number;
      maxContextMessages?: number;
      messageRetentionDays?: number;
      allowedJids?: string[];
      safeModeEnabled?: boolean;
      timezone?: string;
      scheduleEnabled?: boolean;
      schedule?: Array<{ day: number; start: string; end: string }>;
      dailyAiRequestsLimit?: number;
      dailyAiTokensLimit?: number;
    },
  ) {
    return this.pool.query(
      `UPDATE tenant_settings SET
        gemini_api_key_encrypted = COALESCE($2, gemini_api_key_encrypted),
        gemini_model = COALESCE($3, gemini_model),
        system_prompt = COALESCE($4, system_prompt),
        away_context = COALESCE($5, away_context),
        default_reply_mode = COALESCE($6, default_reply_mode),
        global_ai_enabled = COALESCE($7, global_ai_enabled),
        auto_pause_on_human_reply = COALESCE($8, auto_pause_on_human_reply),
        allow_groups = COALESCE($9, allow_groups),
        message_debounce_ms = COALESCE($10, message_debounce_ms),
        max_context_messages = COALESCE($11, max_context_messages),
        message_retention_days = COALESCE($12, message_retention_days),
        allowed_jids = COALESCE($13, allowed_jids),
        safe_mode_enabled = COALESCE($14, safe_mode_enabled),
        timezone = COALESCE($15, timezone),
        schedule_enabled = COALESCE($16, schedule_enabled),
        schedule = COALESCE($17::jsonb, schedule),
        daily_ai_requests_limit = COALESCE($18, daily_ai_requests_limit),
        daily_ai_tokens_limit = COALESCE($19, daily_ai_tokens_limit),
        gemini_last_tested_at = CASE
          WHEN $2 IS NOT NULL OR ($3 IS NOT NULL AND $3 IS DISTINCT FROM gemini_model)
          THEN NULL ELSE gemini_last_tested_at END,
        updated_at = now()
       WHERE user_id = $1`,
      [
        userId,
        values.geminiApiKeyEncrypted,
        values.geminiModel,
        values.systemPrompt,
        values.awayContext,
        values.defaultReplyMode,
        values.globalAiEnabled,
        values.autoPauseOnHumanReply,
        values.allowGroups,
        values.messageDebounceMs,
        values.maxContextMessages,
        values.messageRetentionDays,
        values.allowedJids,
        values.safeModeEnabled,
        values.timezone,
        values.scheduleEnabled,
        values.schedule ? JSON.stringify(values.schedule) : null,
        values.dailyAiRequestsLimit,
        values.dailyAiTokensLimit,
      ],
    );
  }

  async clearMessageHistory(userId: string) {
    const result = await this.pool.query(
      "DELETE FROM messages WHERE user_id=$1",
      [userId],
    );
    return result.rowCount ?? 0;
  }

  async cleanupExpiredData() {
    const messages = await this.pool.query(
      `DELETE FROM messages m
       USING tenant_settings s
       WHERE m.user_id=s.user_id
         AND m.created_at < now() - make_interval(days => s.message_retention_days)`,
    );
    await this.pool.query(
      `DELETE FROM conversations c
       USING tenant_settings s
       WHERE c.user_id=s.user_id
         AND c.updated_at < now() - make_interval(days => s.message_retention_days)
         AND NOT EXISTS (
           SELECT 1 FROM messages m WHERE m.conversation_id=c.id
         )`,
    );
    await this.pool.query(
      `DELETE FROM login_sessions WHERE expires_at <= now()`,
    );
    await this.pool.query(
      `DELETE FROM email_verifications WHERE expires_at <= now()`,
    );
    await this.pool.query(
      `DELETE FROM password_resets WHERE expires_at <= now()`,
    );
    await this.pool.query(
      `DELETE FROM ai_operations WHERE created_at < now() - interval '365 days'`,
    );
    await this.pool.query(
      `DELETE FROM audit_events WHERE created_at < now() - interval '365 days'`,
    );
    await this.pool.query(
      `DELETE FROM notifications WHERE created_at < now() - interval '90 days'`,
    );
    await this.pool.query(
      `DELETE FROM rate_limit_events WHERE created_at < now() - interval '30 days'`,
    );
    return messages.rowCount ?? 0;
  }

  clearGeminiKey(userId: string) {
    return this.pool.query(
      `UPDATE tenant_settings
       SET gemini_api_key_encrypted=NULL,
         gemini_last_tested_at=NULL,
         updated_at=now()
       WHERE user_id=$1`,
      [userId],
    );
  }

  async setGlobalAi(userId: string, enabled: boolean) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE tenant_settings SET global_ai_enabled=$2, updated_at=now() WHERE user_id=$1",
        [userId, enabled],
      );
      if (!enabled) {
        await client.query(
          "UPDATE conversations SET mode='human', manual_override=true, takeover_until=NULL, updated_at=now() WHERE user_id=$1",
          [userId],
        );
      } else {
        await client.query(
          "UPDATE conversations SET mode='ai', manual_override=false, takeover_until=NULL, updated_at=now() WHERE user_id=$1",
          [userId],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async getConversation(userId: string, jid: string) {
    const result = await this.pool.query<TenantConversation>(
      `INSERT INTO conversations(user_id, jid, mode, manual_override)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, jid) DO UPDATE SET updated_at = conversations.updated_at
       RETURNING id, jid, display_name AS "displayName", mode,
         manual_override AS "manualOverride",
         takeover_until::text AS "takeoverUntil",
         updated_at::text AS "updatedAt"`,
      [
        userId,
        jid,
        (await this.getSettings(userId)).globalAiEnabled ? "ai" : "human",
        !(await this.getSettings(userId)).globalAiEnabled,
      ],
    );
    const conversation = result.rows[0];
    if (!conversation) throw new Error("Failed to get conversation");
    return conversation;
  }

  async setConversationMode(userId: string, jid: string, enabled: boolean) {
    await this.getConversation(userId, jid);
    await this.pool.query(
      `UPDATE conversations
       SET mode=$3, manual_override=$4, takeover_until=NULL, updated_at=now()
       WHERE user_id=$1 AND jid=$2`,
      [userId, jid, enabled ? "ai" : "human", !enabled],
    );
  }

  async touchConversation(
    userId: string,
    jid: string,
    values: { displayName?: string; lastHumanAt?: Date; lastAiAt?: Date },
  ) {
    const conversation = await this.getConversation(userId, jid);
    await this.pool.query(
      `UPDATE conversations SET display_name=COALESCE($3, display_name),
        last_human_at=COALESCE($4, last_human_at),
        last_ai_at=COALESCE($5, last_ai_at), updated_at=now()
       WHERE user_id=$1 AND jid=$2`,
      [userId, jid, values.displayName, values.lastHumanAt, values.lastAiAt],
    );
    return conversation.id;
  }

  async recordMessage(
    userId: string,
    jid: string,
    role: "contact" | "owner" | "ai",
    body: string,
    whatsappMessageId?: string,
  ) {
    const conversation = await this.getConversation(userId, jid);
    const result = await this.pool.query<{ id: string }>(
      `INSERT INTO messages(
        user_id, conversation_id, role, body, whatsapp_message_id
       ) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (user_id, whatsapp_message_id)
         WHERE whatsapp_message_id IS NOT NULL
       DO NOTHING
       RETURNING id`,
      [userId, conversation.id, role, body, whatsappMessageId ?? null],
    );
    if (!result.rows[0]) return false;
    await this.pool.query(
      "UPDATE conversations SET updated_at=now() WHERE id=$1",
      [conversation.id],
    );
    return true;
  }

  async markGeminiTested(userId: string) {
    await this.pool.query(
      "UPDATE tenant_settings SET gemini_last_tested_at=now(), updated_at=now() WHERE user_id=$1",
      [userId],
    );
  }

  async recordAiOperation(
    userId: string,
    values: {
      jid: string;
      status: "success" | "failed";
      model: string;
      latencyMs: number;
      retryCount?: number;
      errorCode?: string;
      inputTokens?: number;
      outputTokens?: number;
    },
  ) {
    await this.pool.query(
      `INSERT INTO ai_operations(
        user_id, conversation_id, status, model, latency_ms, retry_count,
        error_code, input_tokens, output_tokens
       )
       SELECT $1, c.id, $3, $4, $5, $6, $7, $8, $9
       FROM conversations c
       WHERE c.user_id=$1 AND c.jid=$2`,
      [
        userId,
        values.jid,
        values.status,
        values.model,
        values.latencyMs,
        values.retryCount ?? 0,
        values.errorCode ?? null,
        values.inputTokens ?? 0,
        values.outputTokens ?? 0,
      ],
    );
  }

  async getKnowledgeContext(userId: string) {
    const result = await this.pool.query<{ title: string; content: string }>(
      `SELECT title, content
       FROM knowledge_documents
       WHERE user_id=$1 AND enabled
       ORDER BY updated_at DESC LIMIT 20`,
      [userId],
    );
    return result.rows
      .map((item) => `[${item.title}]\n${item.content}`)
      .join("\n\n")
      .slice(0, 20_000);
  }

  async getContactKnowledgeContext(userId: string, jid: string) {
    const result = await this.pool.query<{ title: string; content: string }>(
      `SELECT k.title, k.content
       FROM conversations c
       JOIN knowledge_documents k ON
         k.user_id=c.user_id
         AND k.enabled
         AND (cardinality(c.knowledge_document_ids)=0 OR k.id=ANY(c.knowledge_document_ids))
       WHERE c.user_id=$1 AND c.jid=$2
       ORDER BY k.updated_at DESC LIMIT 20`,
      [userId, jid],
    );
    return result.rows.map((item) => `[${item.title}]\n${item.content}`).join("\n\n").slice(0, 20_000);
  }

  async getConversationRule(userId: string, jid: string) {
    const result = await this.pool.query<{
      replyMode: "auto" | "manual" | "approval";
      customPersona: string | null;
      knowledgeDocumentIds: string[];
      replyIntervalSeconds: number;
    }>(
      `SELECT
        CASE WHEN c.reply_mode='inherit' THEN s.default_reply_mode ELSE c.reply_mode END AS "replyMode",
        c.custom_persona AS "customPersona",
        c.knowledge_document_ids AS "knowledgeDocumentIds",
        c.reply_interval_seconds AS "replyIntervalSeconds"
       FROM conversations c
       JOIN tenant_settings s ON s.user_id=c.user_id
       WHERE c.user_id=$1 AND c.jid=$2`,
      [userId, jid],
    );
    return result.rows[0] ?? null;
  }

  async updateConversationRule(
    userId: string,
    jid: string,
    values: {
      replyMode: "inherit" | "auto" | "manual" | "approval";
      customPersona: string | null;
      knowledgeDocumentIds: string[];
      replyIntervalSeconds: number;
    },
  ) {
    await this.getConversation(userId, jid);
    await this.pool.query(
      `UPDATE conversations SET
        reply_mode=$3,
        custom_persona=$4,
        knowledge_document_ids=$5::uuid[],
        reply_interval_seconds=$6,
        updated_at=now()
       WHERE user_id=$1 AND jid=$2`,
      [
        userId,
        jid,
        values.replyMode,
        values.customPersona,
        values.knowledgeDocumentIds,
        values.replyIntervalSeconds,
      ],
    );
  }

  async recordAiDecision(
    userId: string,
    jid: string,
    decision: string,
    detail: Record<string, unknown>,
  ) {
    await this.pool.query(
      `UPDATE conversations
       SET last_ai_decision=$3,
         last_ai_decision_at=now(),
         last_ai_decision_detail=$4::jsonb,
         updated_at=now()
       WHERE user_id=$1 AND jid=$2`,
      [userId, jid, decision, JSON.stringify(detail)],
    );
  }

  async isReplyIntervalElapsed(userId: string, jid: string) {
    const result = await this.pool.query<{ allowed: boolean }>(
      `SELECT (
        c.reply_interval_seconds=0
        OR c.last_ai_at IS NULL
        OR c.last_ai_at <= now() - make_interval(secs => c.reply_interval_seconds)
       ) AS allowed
       FROM conversations c WHERE c.user_id=$1 AND c.jid=$2`,
      [userId, jid],
    );
    return result.rows[0]?.allowed ?? false;
  }

  async createAiDraft(
    userId: string,
    values: {
      jid: string;
      body: string;
      model: string;
      latencyMs: number;
      inputTokens: number;
      outputTokens: number;
    },
  ) {
    const result = await this.pool.query(
      `INSERT INTO ai_reply_drafts(
        user_id, conversation_id, body, model, latency_ms,
        input_tokens, output_tokens
       )
       SELECT $1,c.id,$3,$4,$5,$6,$7
       FROM conversations c WHERE c.user_id=$1 AND c.jid=$2
       RETURNING id, body, status, model, latency_ms AS "latencyMs",
         input_tokens AS "inputTokens", output_tokens AS "outputTokens",
         created_at::text AS "createdAt"`,
      [
        userId,
        values.jid,
        values.body,
        values.model,
        values.latencyMs,
        values.inputTokens,
        values.outputTokens,
      ],
    );
    return result.rows[0];
  }

  async resolveDraft(
    userId: string,
    draftId: string,
    status: "approved" | "rejected",
  ) {
    const result = await this.pool.query<{
      body: string;
      jid: string;
    }>(
      `UPDATE ai_reply_drafts d
       SET status=$3, resolved_at=now()
       FROM conversations c
       WHERE d.id=$2 AND d.user_id=$1 AND d.conversation_id=c.id
         AND d.status='pending'
       RETURNING d.body, c.jid`,
      [userId, draftId, status],
    );
    return result.rows[0] ?? null;
  }

  async listDrafts(userId: string) {
    const result = await this.pool.query(
      `SELECT d.id, d.body, d.status, d.model,
        d.latency_ms AS "latencyMs",
        d.created_at::text AS "createdAt",
        c.jid, c.display_name AS "displayName"
       FROM ai_reply_drafts d
       JOIN conversations c ON c.id=d.conversation_id
       WHERE d.user_id=$1 AND d.status='pending'
       ORDER BY d.created_at DESC LIMIT 100`,
      [userId],
    );
    return result.rows;
  }

  async createEscalation(
    userId: string,
    values: {
      jid?: string;
      type: string;
      title: string;
      detail: string;
      data?: Record<string, unknown>;
    },
  ) {
    const result = await this.pool.query(
      `INSERT INTO escalations(
        user_id, conversation_id, type, title, detail, data
       )
       SELECT $1,c.id,$3,$4,$5,$6::jsonb
       FROM (SELECT $2::text AS jid) input
       LEFT JOIN conversations c ON c.user_id=$1 AND c.jid=input.jid
       RETURNING id`,
      [
        userId,
        values.jid ?? null,
        values.type,
        values.title,
        values.detail,
        JSON.stringify(values.data ?? {}),
      ],
    );
    return result.rows[0]?.id;
  }

  async listEscalations(userId: string) {
    const result = await this.pool.query(
      `SELECT e.id,e.type,e.title,e.detail,e.data,e.status,
        e.created_at::text AS "createdAt",
        e.resolved_at::text AS "resolvedAt",
        c.jid,c.display_name AS "displayName"
       FROM escalations e
       LEFT JOIN conversations c ON c.id=e.conversation_id
       WHERE e.user_id=$1 AND e.status='open'
       ORDER BY e.created_at DESC LIMIT 200`,
      [userId],
    );
    return result.rows;
  }

  resolveEscalation(
    userId: string,
    id: string,
    status: "handled" | "ignored",
  ) {
    return this.pool.query(
      `UPDATE escalations
       SET status=$3,resolved_at=now()
       WHERE user_id=$1 AND id=$2`,
      [userId, id, status],
    );
  }

  async resolveEscalationsByType(userId: string, type: string) {
    await this.pool.query(
      `UPDATE escalations
       SET status='handled',resolved_at=now()
       WHERE user_id=$1 AND type=$2 AND status='open'`,
      [userId, type],
    );
  }

  async resolveConversationEscalations(userId: string, jid: string) {
    await this.pool.query(
      `UPDATE escalations e
       SET status='handled',resolved_at=now()
       FROM conversations c
       WHERE e.conversation_id=c.id
         AND e.user_id=$1 AND c.jid=$2
         AND e.status='open'`,
      [userId, jid],
    );
  }

  async savePushSubscription(
    userId: string,
    values: {
      endpoint: string;
      p256dh: string;
      auth: string;
      userAgent?: string;
    },
  ) {
    await this.pool.query(
      `INSERT INTO push_subscriptions(user_id,endpoint,p256dh,auth,user_agent)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (user_id,endpoint) DO UPDATE SET
         p256dh=EXCLUDED.p256dh,auth=EXCLUDED.auth,
         user_agent=EXCLUDED.user_agent,updated_at=now()`,
      [userId, values.endpoint, values.p256dh, values.auth, values.userAgent ?? null],
    );
  }

  async listPushSubscriptions(userId: string) {
    const result = await this.pool.query<{
      id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
    }>(
      `SELECT id,endpoint,p256dh,auth
       FROM push_subscriptions WHERE user_id=$1`,
      [userId],
    );
    return result.rows;
  }

  deletePushSubscription(userId: string, endpoint: string) {
    return this.pool.query(
      "DELETE FROM push_subscriptions WHERE user_id=$1 AND endpoint=$2",
      [userId, endpoint],
    );
  }

  async listKnowledgeDocuments(userId: string) {
    const result = await this.pool.query<KnowledgeDocument>(
      `SELECT id, title, content, enabled,
        created_at::text AS "createdAt", updated_at::text AS "updatedAt"
       FROM knowledge_documents
       WHERE user_id=$1 ORDER BY updated_at DESC`,
      [userId],
    );
    return result.rows;
  }

  async upsertKnowledgeDocument(
    userId: string,
    values: {
      id?: string;
      title: string;
      content: string;
      enabled: boolean;
    },
  ) {
    const result = await this.pool.query<KnowledgeDocument>(
      `INSERT INTO knowledge_documents(id, user_id, title, content, enabled)
       VALUES (COALESCE($1, gen_random_uuid()), $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET
         title=EXCLUDED.title,
         content=EXCLUDED.content,
         enabled=EXCLUDED.enabled,
         updated_at=now()
       WHERE knowledge_documents.user_id=EXCLUDED.user_id
       RETURNING id, title, content, enabled,
         created_at::text AS "createdAt", updated_at::text AS "updatedAt"`,
      [values.id ?? null, userId, values.title, values.content, values.enabled],
    );
    if (!result.rows[0]) throw new Error("Knowledge document not found");
    return result.rows[0];
  }

  async deleteKnowledgeDocument(userId: string, id: string) {
    return this.pool.query(
      "DELETE FROM knowledge_documents WHERE user_id=$1 AND id=$2",
      [userId, id],
    );
  }

  async createNotification(
    userId: string,
    values: {
      type: string;
      title: string;
      body: string;
      data?: Record<string, unknown>;
    },
  ) {
    const result = await this.pool.query<TenantNotification>(
      `INSERT INTO notifications(user_id, type, title, body, data)
       VALUES ($1,$2,$3,$4,$5::jsonb)
       RETURNING id, type, title, body, data, read_at::text AS "readAt",
         created_at::text AS "createdAt"`,
      [
        userId,
        values.type,
        values.title,
        values.body,
        JSON.stringify(values.data ?? {}),
      ],
    );
    return result.rows[0];
  }

  async listNotifications(userId: string) {
    const result = await this.pool.query<TenantNotification>(
      `SELECT id, type, title, body, data,
        read_at::text AS "readAt", created_at::text AS "createdAt"
       FROM notifications WHERE user_id=$1
       ORDER BY created_at DESC LIMIT 100`,
      [userId],
    );
    return result.rows;
  }

  markNotificationRead(userId: string, id: string) {
    return this.pool.query(
      "UPDATE notifications SET read_at=COALESCE(read_at, now()) WHERE user_id=$1 AND id=$2",
      [userId, id],
    );
  }

  markReviewRequired(userId: string, jid: string, reason: string) {
    return this.pool.query(
      `UPDATE conversations
       SET needs_review=true, review_reason=$3, mode='human',
         manual_override=true, updated_at=now()
       WHERE user_id=$1 AND jid=$2`,
      [userId, jid, reason],
    );
  }

  clearReview(userId: string, jid: string) {
    return this.pool.query(
      `UPDATE conversations
       SET needs_review=false, review_reason=NULL, updated_at=now()
       WHERE user_id=$1 AND jid=$2`,
      [userId, jid],
    );
  }

  async listConversationMessages(userId: string, jid: string, limit = 100) {
    const result = await this.pool.query(
      `SELECT m.id, m.role, m.body, m.created_at::text AS "createdAt"
       FROM messages m
       JOIN conversations c ON c.id=m.conversation_id
       WHERE c.user_id=$1 AND c.jid=$2
       ORDER BY m.created_at DESC LIMIT $3`,
      [userId, jid, limit],
    );
    return result.rows.reverse();
  }

  async listSessions(userId: string, currentTokenHash: string) {
    const result = await this.pool.query(
      `SELECT id, user_agent AS "userAgent", ip_address AS "ipAddress",
        created_at::text AS "createdAt", last_seen_at::text AS "lastSeenAt",
        expires_at::text AS "expiresAt",
        token_hash=$2 AS "current"
       FROM login_sessions
       WHERE user_id=$1 AND expires_at>now()
       ORDER BY last_seen_at DESC`,
      [userId, currentTokenHash],
    );
    return result.rows;
  }

  revokeSession(userId: string, sessionId: string) {
    return this.pool.query(
      "DELETE FROM login_sessions WHERE user_id=$1 AND id=$2",
      [userId, sessionId],
    );
  }

  touchSession(tokenHash: string, userAgent?: string, ip?: string) {
    return this.pool.query(
      `UPDATE login_sessions
       SET last_seen_at=now(),
         user_agent=COALESCE(NULLIF($2,''), user_agent),
         ip_address=COALESCE(NULLIF($3,''), ip_address)
       WHERE token_hash=$1`,
      [tokenHash, userAgent ?? "", ip ?? ""],
    );
  }

  async getAiUsage(userId: string) {
    const result = await this.pool.query(
      `SELECT
        COUNT(*)::int AS requests,
        COALESCE(sum(input_tokens + output_tokens), 0)::int AS tokens
       FROM ai_operations
        WHERE user_id=$1
          AND created_at >= (
            date_trunc('day', now() AT TIME ZONE (
              SELECT timezone FROM tenant_settings WHERE user_id=$1
            )) AT TIME ZONE (
              SELECT timezone FROM tenant_settings WHERE user_id=$1
            )
          )
         AND status='success'`,
      [userId],
    );
    return result.rows[0] ?? { requests: 0, tokens: 0 };
  }

  async canUseAi(userId: string, jid: string) {
    const result = await this.pool.query<{ allowed: boolean }>(
      `SELECT
        (s.global_ai_enabled
          AND c.mode='ai'
          AND NOT c.manual_override
          AND NOT c.needs_review
          AND (NOT s.schedule_enabled OR is_takeover_scheduled(s.schedule, s.timezone, now()))
          AND (SELECT COUNT(*) FROM ai_operations a
               WHERE a.user_id=s.user_id
                 AND a.created_at >= (
                   date_trunc('day', now() AT TIME ZONE s.timezone)
                   AT TIME ZONE s.timezone
                 )) < s.daily_ai_requests_limit
          AND (SELECT COALESCE(sum(a.input_tokens + a.output_tokens), 0)
               FROM ai_operations a
               WHERE a.user_id=s.user_id
                 AND a.created_at >= (
                   date_trunc('day', now() AT TIME ZONE s.timezone)
                   AT TIME ZONE s.timezone
                 )) < s.daily_ai_tokens_limit
        ) AS allowed
       FROM tenant_settings s
       JOIN conversations c ON c.user_id=s.user_id AND c.jid=$2
       WHERE s.user_id=$1`,
      [userId, jid],
    );
    return result.rows[0]?.allowed ?? false;
  }

  async getAiDecision(userId: string, jid: string) {
    const result = await this.pool.query<{
      reason: string;
      detail: Record<string, unknown>;
    }>(
      `SELECT CASE
        WHEN NOT s.global_ai_enabled THEN 'global-disabled'
        WHEN c.mode<>'ai' OR c.manual_override THEN 'manual-override'
        WHEN c.needs_review THEN 'needs-review'
        WHEN s.schedule_enabled AND NOT is_takeover_scheduled(s.schedule,s.timezone,now()) THEN 'outside-schedule'
        WHEN NOT w.status='connected' THEN 'whatsapp-disconnected'
        WHEN (SELECT COUNT(*) FROM ai_operations a WHERE a.user_id=s.user_id
          AND a.created_at >= (date_trunc('day',now() AT TIME ZONE s.timezone) AT TIME ZONE s.timezone))
          >= s.daily_ai_requests_limit THEN 'request-limit'
        WHEN (SELECT COALESCE(sum(a.input_tokens+a.output_tokens),0) FROM ai_operations a
          WHERE a.user_id=s.user_id AND a.created_at >=
          (date_trunc('day',now() AT TIME ZONE s.timezone) AT TIME ZONE s.timezone))
          >= s.daily_ai_tokens_limit THEN 'token-limit'
        WHEN c.reply_interval_seconds>0 AND c.last_ai_at IS NOT NULL
          AND c.last_ai_at > now()-make_interval(secs=>c.reply_interval_seconds) THEN 'reply-interval'
        WHEN s.gemini_api_key_encrypted IS NULL THEN 'gemini-key-missing'
        ELSE 'eligible'
       END AS reason,
       jsonb_build_object(
         'globalEnabled',s.global_ai_enabled,
         'conversationMode',c.mode,
         'whatsappStatus',w.status,
         'scheduleEnabled',s.schedule_enabled,
         'timezone',s.timezone,
         'replyIntervalSeconds',c.reply_interval_seconds
       ) AS detail
       FROM tenant_settings s
       JOIN conversations c ON c.user_id=s.user_id AND c.jid=$2
       JOIN whatsapp_accounts w ON w.user_id=s.user_id
       WHERE s.user_id=$1`,
      [userId, jid],
    );
    return result.rows[0] ?? { reason: "conversation-not-found", detail: {} };
  }

  async exportTenantData(userId: string) {
    const [
      user,
      settings,
      runtime,
      conversations,
      messages,
      activity,
      knowledge,
      notifications,
      sessions,
    ] =
      await Promise.all([
        this.findUserById(userId),
        this.getSettings(userId),
        this.getWhatsAppRuntime(userId),
        this.pool.query(
          `SELECT jid, display_name AS "displayName", mode,
            manual_override AS "manualOverride",
            takeover_until::text AS "takeoverUntil",
            created_at::text AS "createdAt",
            updated_at::text AS "updatedAt"
           FROM conversations WHERE user_id=$1 ORDER BY updated_at DESC`,
          [userId],
        ),
        this.pool.query(
          `SELECT c.jid, m.role, m.body, m.created_at::text AS "createdAt"
           FROM messages m
           JOIN conversations c ON c.id=m.conversation_id
           WHERE m.user_id=$1 ORDER BY m.created_at`,
          [userId],
        ),
        this.listTenantActivity(userId, 1_000),
        this.listKnowledgeDocuments(userId),
        this.listNotifications(userId),
        this.pool.query(
          `SELECT id, user_agent AS "userAgent", ip_address AS "ipAddress",
            created_at::text AS "createdAt", last_seen_at::text AS "lastSeenAt",
            expires_at::text AS "expiresAt"
           FROM login_sessions WHERE user_id=$1 AND expires_at>now()`,
          [userId],
        ),
      ]);
    if (!user) throw new Error("User not found");
    return {
      exportedAt: new Date().toISOString(),
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        avatar: user.avatar,
      },
      settings: {
        ...settings,
        geminiApiKeyEncrypted: undefined,
      },
      runtime: { ...runtime, pairingQr: undefined },
      conversations: conversations.rows,
      messages: messages.rows,
      activity,
      knowledge,
      notifications,
      sessions: sessions.rows,
    };
  }

  listConversations(userId: string) {
    return this.pool
      .query<TenantConversation>(
        `SELECT id, jid, display_name AS "displayName", mode,
          manual_override AS "manualOverride",
          takeover_until::text AS "takeoverUntil",
          updated_at::text AS "updatedAt",
          needs_review AS "needsReview",
          review_reason AS "reviewReason",
          reply_mode AS "replyMode",
          custom_persona AS "customPersona",
          knowledge_document_ids AS "knowledgeDocumentIds",
          reply_interval_seconds AS "replyIntervalSeconds",
          last_ai_decision AS "lastAiDecision",
          last_ai_decision_at::text AS "lastAiDecisionAt",
          last_ai_decision_detail AS "lastAiDecisionDetail"
         FROM conversations WHERE user_id=$1
         ORDER BY updated_at DESC LIMIT 100`,
        [userId],
      )
      .then((result) => result.rows);
  }

  async searchConversations(
    userId: string,
    options: {
      query: string;
      mode: "all" | "ai" | "human";
      kind: "all" | "direct" | "group";
      sort: "recent" | "name";
      page: number;
      pageSize: number;
    },
  ) {
    const filters = ["c.user_id=$1"];
    const values: unknown[] = [userId];
    let parameter = 2;
    if (options.query) {
      filters.push(
        `(COALESCE(c.display_name, '') ILIKE '%' || $${parameter} || '%' OR c.jid ILIKE '%' || $${parameter} || '%')`,
      );
      values.push(options.query);
      parameter += 1;
    }
    if (options.mode !== "all") {
      filters.push(`c.mode=$${parameter}`);
      values.push(options.mode);
      parameter += 1;
    }
    if (options.kind !== "all") {
      filters.push(
        options.kind === "group"
          ? `c.jid LIKE '%@g.us'`
          : `c.jid NOT LIKE '%@g.us'`,
      );
    }
    const where = filters.join(" AND ");
    const order =
      options.sort === "name"
        ? `lower(COALESCE(c.display_name, c.jid)) ASC`
        : `c.updated_at DESC`;
    const offset = (options.page - 1) * options.pageSize;
    const [items, count] = await Promise.all([
      this.pool.query<TenantConversation>(
        `SELECT c.id, c.jid, c.display_name AS "displayName", c.mode,
          c.manual_override AS "manualOverride",
          c.takeover_until::text AS "takeoverUntil",
          c.updated_at::text AS "updatedAt",
          c.needs_review AS "needsReview",
          c.review_reason AS "reviewReason",
          c.reply_mode AS "replyMode",
          c.custom_persona AS "customPersona",
          c.knowledge_document_ids AS "knowledgeDocumentIds",
          c.reply_interval_seconds AS "replyIntervalSeconds",
          c.last_ai_decision AS "lastAiDecision",
          c.last_ai_decision_at::text AS "lastAiDecisionAt",
          c.last_ai_decision_detail AS "lastAiDecisionDetail",
          left(latest.body, 140) AS "lastMessagePreview",
          latest.created_at::text AS "lastMessageAt"
         FROM conversations c
         LEFT JOIN LATERAL (
           SELECT m.body, m.created_at
           FROM messages m
           WHERE m.conversation_id=c.id
           ORDER BY m.created_at DESC
           LIMIT 1
         ) latest ON true
         WHERE ${where}
         ORDER BY ${order}
         LIMIT $${parameter} OFFSET $${parameter + 1}`,
        [...values, options.pageSize, offset],
      ),
      this.pool.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count FROM conversations c WHERE ${where}`,
        values,
      ),
    ]);
    return {
      items: items.rows,
      total: count.rows[0]?.count ?? 0,
      page: options.page,
      pageSize: options.pageSize,
    };
  }

  async listTenantActivity(userId: string, limit = 30) {
    const result = await this.pool.query<TenantActivity>(
      `SELECT id, action, metadata, created_at::text AS "createdAt"
       FROM audit_events
       WHERE user_id=$1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, limit],
    );
    return result.rows;
  }

  async recordRateLimitEvent(
    userId: string | null,
    scope: string,
  ) {
    await this.pool.query(
    "INSERT INTO rate_limit_events(user_id, scope) VALUES ($1,$2)",
    [userId, scope],
    );
  }

  async canAiReply(userId: string, jid: string) {
    return this.canUseAi(userId, jid);
  }

  async getMessages(userId: string, jid: string, limit: number) {
    const result = await this.pool.query<{
      role: "contact" | "owner" | "ai";
      text: string;
      timestamp: string;
    }>(
      `SELECT m.role, m.body AS text, m.created_at::text AS timestamp
       FROM messages m
       JOIN conversations c ON c.id=m.conversation_id
       WHERE c.user_id=$1 AND c.jid=$2
         AND NOT (m.role='owner' AND m.body LIKE '!%')
       ORDER BY m.created_at DESC LIMIT $3`,
      [userId, jid, limit],
    );
    return result.rows.reverse();
  }

  async setWhatsAppRuntime(userId: string, runtime: Partial<WhatsAppRuntime>) {
    await this.initializeTenant(userId);
    await this.pool.query(
      `UPDATE whatsapp_accounts SET
        status=CASE WHEN $2 THEN $3 ELSE status END,
        pairing_qr=CASE WHEN $4 THEN $5 ELSE pairing_qr END,
        phone_jid=CASE WHEN $6 THEN $7 ELSE phone_jid END,
        last_error=CASE WHEN $8 THEN $9 ELSE last_error END,
        connected_at=CASE WHEN $2 AND $3='connected' THEN now() ELSE connected_at END,
        updated_at=now()
       WHERE user_id=$1`,
      [
        userId,
        runtime.status !== undefined,
        runtime.status,
        runtime.pairingQr !== undefined,
        runtime.pairingQr,
        runtime.phoneJid !== undefined,
        runtime.phoneJid,
        runtime.lastError !== undefined,
        runtime.lastError,
      ],
    );
  }

  async getWhatsAppRuntime(userId: string): Promise<WhatsAppRuntime> {
    await this.initializeTenant(userId);
    const result = await this.pool.query<WhatsAppRuntime>(
      `SELECT status, pairing_qr AS "pairingQr",
        phone_jid AS "phoneJid", last_error AS "lastError"
       FROM whatsapp_accounts WHERE user_id=$1`,
      [userId],
    );
    return (
      result.rows[0] ?? {
        status: "disconnected",
        pairingQr: null,
        phoneJid: null,
        lastError: null,
      }
    );
  }

  audit(
    userId: string | null,
    action: string,
    metadata: Record<string, unknown>,
    ipAddress?: string,
  ) {
    return this.pool.query(
      `INSERT INTO audit_events(user_id, action, metadata, ip_address)
       VALUES ($1,$2,$3,$4)`,
      [userId, action, metadata, ipAddress ?? null],
    );
  }

  async health() {
    await this.pool.query("SELECT 1");
  }

  async listLinkedUserIds() {
    const result = await this.pool.query<{ userId: string }>(
      `SELECT user_id AS "userId" FROM whatsapp_accounts
       WHERE status <> 'disconnected' OR phone_jid IS NOT NULL`,
    );
    return result.rows.map((row) => row.userId);
  }

  async listAdminUsers() {
    const result = await this.pool.query<{
      id: string;
      email: string;
      displayName: string;
      avatar: string | null;
      isSuspended: boolean;
      createdAt: string;
      whatsappStatus: string;
      phoneJid: string | null;
      aiEnabled: boolean;
      hasGeminiKey: boolean;
      conversations: number;
      messages24h: number;
      activeSessions: number;
      lastActivityAt: string | null;
    }>(
      `SELECT
        u.id,
        u.email,
        u.display_name AS "displayName",
        u.avatar,
        u.is_suspended AS "isSuspended",
        u.created_at::text AS "createdAt",
        COALESCE(w.status, 'disconnected') AS "whatsappStatus",
        w.phone_jid AS "phoneJid",
        COALESCE(s.global_ai_enabled, false) AS "aiEnabled",
        (s.gemini_api_key_encrypted IS NOT NULL) AS "hasGeminiKey",
        COUNT(DISTINCT c.id)::int AS conversations,
        COUNT(DISTINCT m24.id)::int AS "messages24h",
        COUNT(DISTINCT ls.id)::int AS "activeSessions",
        MAX(a.created_at)::text AS "lastActivityAt"
       FROM users u
       LEFT JOIN whatsapp_accounts w ON w.user_id = u.id
       LEFT JOIN tenant_settings s ON s.user_id = u.id
       LEFT JOIN conversations c ON c.user_id = u.id
       LEFT JOIN messages m24 ON m24.user_id = u.id
         AND m24.created_at >= now() - interval '24 hours'
       LEFT JOIN login_sessions ls ON ls.user_id = u.id
         AND ls.expires_at > now()
       LEFT JOIN audit_events a ON a.user_id = u.id
       GROUP BY u.id, u.avatar, w.status, w.phone_jid, s.global_ai_enabled,
         s.gemini_api_key_encrypted
       ORDER BY u.created_at DESC`,
    );
    return result.rows;
  }

  async getAdminOverview() {
    const result = await this.pool.query<{
      users: number;
      suspendedUsers: number;
      activeSessions: number;
      connectedWhatsApp: number;
      aiEnabledUsers: number;
      conversations: number;
      messages24h: number;
      messages7d: number;
      aiMessages24h: number;
      aiLatency24h: number;
      aiFailures24h: number;
    }>(
      `SELECT
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM users WHERE is_suspended) AS "suspendedUsers",
        (SELECT COUNT(*)::int FROM login_sessions WHERE expires_at > now()) AS "activeSessions",
        (SELECT COUNT(*)::int FROM whatsapp_accounts WHERE status = 'connected') AS "connectedWhatsApp",
        (SELECT COUNT(*)::int FROM tenant_settings WHERE global_ai_enabled) AS "aiEnabledUsers",
        (SELECT COUNT(*)::int FROM conversations) AS conversations,
        (SELECT COUNT(*)::int FROM messages WHERE created_at >= now() - interval '24 hours') AS "messages24h",
        (SELECT COUNT(*)::int FROM messages WHERE created_at >= now() - interval '7 days') AS "messages7d",
        (SELECT COUNT(*)::int FROM messages WHERE role = 'ai' AND created_at >= now() - interval '24 hours') AS "aiMessages24h",
        COALESCE((SELECT round(avg(latency_ms))::int FROM ai_operations WHERE status='success' AND created_at >= now() - interval '24 hours'), 0) AS "aiLatency24h",
        (SELECT COUNT(*)::int FROM ai_operations WHERE status='failed' AND created_at >= now() - interval '24 hours') AS "aiFailures24h"`,
    );
    return result.rows[0];
  }

  async listAdminActivity(limit = 100) {
    const result = await this.pool.query<{
      id: string;
      action: string;
      metadata: Record<string, unknown>;
      ipAddress: string | null;
      userId: string | null;
      email: string | null;
      displayName: string | null;
      createdAt: string;
    }>(
      `SELECT a.id, a.action, a.metadata, a.ip_address AS "ipAddress",
        a.user_id AS "userId", u.email, u.display_name AS "displayName",
        a.created_at::text AS "createdAt"
       FROM audit_events a
       LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC
       LIMIT $1`,
      [limit],
    );
    return result.rows;
  }

  async setUserSuspended(userId: string, suspended: boolean) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE users SET is_suspended=$2, updated_at=now() WHERE id=$1",
        [userId, suspended],
      );
      if (suspended) {
        await client.query("DELETE FROM login_sessions WHERE user_id=$1", [userId]);
        await client.query(
          "UPDATE tenant_settings SET global_ai_enabled=false, updated_at=now() WHERE user_id=$1",
          [userId],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async revokeUserSessions(userId: string) {
    await this.pool.query("DELETE FROM login_sessions WHERE user_id=$1", [userId]);
  }

  async deleteUser(userId: string) {
    const result = await this.pool.query(
      "DELETE FROM users WHERE id=$1 RETURNING id",
      [userId],
    );
    return Boolean(result.rows[0]);
  }

  async getAdminTraffic() {
    const result = await this.pool.query<{
      hour: string;
      messages: number;
      aiMessages: number;
    }>(
      `SELECT hours.hour::text AS hour,
        COUNT(m.id)::int AS messages,
        COUNT(m.id) FILTER (WHERE m.role = 'ai')::int AS "aiMessages"
       FROM generate_series(
         date_trunc('hour', now()) - interval '23 hours',
         date_trunc('hour', now()),
         interval '1 hour'
       ) AS hours(hour)
       LEFT JOIN messages m ON date_trunc('hour', m.created_at) = hours.hour
       GROUP BY hours.hour
       ORDER BY hours.hour`,
    );
    return result.rows;
  }

  private async initializeTenant(userId: string) {
    await this.pool.query(
      `INSERT INTO tenant_settings(user_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [userId],
    );
    await this.pool.query(
      `INSERT INTO whatsapp_accounts(user_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [userId],
    );
  }
}
