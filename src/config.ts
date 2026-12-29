import "dotenv/config";
import { z } from "zod";

const booleanSchema = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((value) => value === true || value === "true" || value === "1");

const schema = z.object({
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required"),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  ADMIN_TOKEN: z.string().min(24, "ADMIN_TOKEN must contain at least 24 characters"),
  DEFAULT_GLOBAL_AI: booleanSchema.default(false),
  AUTO_PAUSE_ON_HUMAN_REPLY: booleanSchema.default(true),
  ALLOW_GROUPS: booleanSchema.default(false),
  MESSAGE_DEBOUNCE_MS: z.coerce.number().int().min(0).max(30000).default(1500),
  MAX_CONTEXT_MESSAGES: z.coerce.number().int().min(2).max(50).default(12),
  TAKEOVER_EXPIRES_SECONDS: z.coerce.number().int().min(0).max(86400).default(0),
  AI_ALLOWED_JIDS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((jid) => jid.trim())
        .filter(Boolean),
    ),
  AI_SYSTEM_PROMPT: z.string().default(""),
  AUTH_DIR: z.string().min(1).default("auth"),
  STATE_FILE: z.string().min(1).default("data/state.json"),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const errors = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  throw new Error(`Invalid environment configuration:\n${errors}`);
}

export const config = parsed.data;
export type AppConfig = typeof config;
