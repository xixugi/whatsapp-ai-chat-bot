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
  awayContext: string;
  defaultReplyMode: "auto" | "manual" | "approval";
  globalAiEnabled: boolean;
  autoPauseOnHumanReply: boolean;
  allowGroups: boolean;
  messageDebounceMs: number;
  maxContextMessages: number;
  messageRetentionDays: number;
  allowedJids: string[];
  geminiLastTestedAt: string | null;
  safeModeEnabled: boolean;
  timezone: string;
  scheduleEnabled: boolean;
  schedule: Array<{ day: number; start: string; end: string }>;
  dailyAiRequestsLimit: number;
  dailyAiTokensLimit: number;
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
  needsReview?: boolean;
  reviewReason?: string | null;
  replyMode?: "inherit" | "auto" | "manual" | "approval";
  customPersona?: string | null;
  knowledgeDocumentIds?: string[];
  replyIntervalSeconds?: number;
  lastAiDecision?: string | null;
  lastAiDecisionAt?: string | null;
  lastAiDecisionDetail?: Record<string, unknown>;
}

export interface TenantActivity {
  id: string;
  action: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export type AiOperationStatus = "success" | "failed";

export interface KnowledgeDocument {
  id: string;
  title: string;
  content: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TenantNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export interface WhatsAppRuntime {
  status: "disconnected" | "pairing" | "connecting" | "connected";
  pairingQr: string | null;
  phoneJid: string | null;
  lastError: string | null;
}
