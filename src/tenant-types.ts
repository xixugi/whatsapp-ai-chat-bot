export interface UserRecord {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string | null;
  googleSub: string | null;
  isSuspended: boolean;
  emailVerified: boolean;
  avatar: string | null;
  pendingEmail: string | null;
}

export interface TenantSettings {
  geminiApiKeyEncrypted: string | null;
  geminiModel: string;
  systemPrompt: string;
  globalAiEnabled: boolean;
  autoPauseOnHumanReply: boolean;
  allowGroups: boolean;
  messageDebounceMs: number;
  maxContextMessages: number;
  messageRetentionDays: number;
  allowedJids: string[];
  geminiLastTestedAt: string | null;
}

export interface TenantConversation {
  id: string;
  jid: string;
  displayName: string | null;
  mode: "human" | "ai";
  manualOverride: boolean;
  takeoverUntil: string | null;
  updatedAt: string;
  lastMessagePreview?: string | null;
  lastMessageAt?: string | null;
}

export interface TenantActivity {
  id: string;
  action: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export type AiOperationStatus = "success" | "failed";

export interface WhatsAppRuntime {
  status: "disconnected" | "pairing" | "connecting" | "connected";
  pairingQr: string | null;
  phoneJid: string | null;
  lastError: string | null;
}
