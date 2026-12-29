import "dotenv/config";
import { z } from "zod";

const booleanSchema = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((value) => value === true || value === "true" || value === "1");

const schema = z.object({
  DATABASE_URL: z.string().url("DATABASE_URL must be a valid PostgreSQL URL"),
  APP_URL: z.string().url("APP_URL must be an absolute public URL"),
  HOST: z.string().min(1).default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3100),
  MASTER_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "MASTER_ENCRYPTION_KEY must be 32 bytes in hex"),
  SESSION_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  SUPER_ADMIN_EMAIL: z
    .string()
    .trim()
    .email()
    .transform((email) => email.toLowerCase())
    .optional(),
  RESEND_API_KEY: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(1).optional(),
  ),
  EMAIL_FROM: z
    .string()
    .min(3)
    .default("Wabot <noreply@xixugi.io>"),
  EMAIL_OTP_MINUTES: z.coerce.number().int().min(5).max(30).default(10),
  START_WHATSAPP_WORKERS: booleanSchema.default(true),
  COOKIE_SECURE: booleanSchema.default(false),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().url().optional(),
  WHATSAPP_AUTH_DIR: z.string().min(1).default("data/whatsapp-auth"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
});

export const saasConfig = schema.parse(process.env);
export type SaasConfig = typeof saasConfig;
