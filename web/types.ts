export interface User {
  id: string;
  email: string;
  displayName: string;
  isSuperAdmin: boolean;
  avatar: string | null;
  pendingEmail: string | null;
  providers: {
    password: boolean;
    google: boolean;
  };
}

export interface TenantSettings {
  geminiKeyConfigured: boolean;
  geminiModel: string;
  systemPrompt: string;
  awayContext: string;
  globalAiEnabled: boolean;
  autoPauseOnHumanReply: boolean;
  allowGroups: boolean;
  messageDebounceMs: number;
  maxContextMessages: number;
  messageRetentionDays: 7 | 30 | 90 | 365;
  allowedJids: string[];
  geminiLastTestedAt: string | null;
  defaultReplyMode: "auto" | "manual" | "approval";
  safeModeEnabled: boolean;
  timezone: string;
  scheduleEnabled: boolean;
  schedule: Array<{ day: number; start: string; end: string }>;
  dailyAiRequestsLimit: number;
  dailyAiTokensLimit: number;
}

export interface Runtime {
  status: "disconnected" | "pairing" | "connecting" | "connected";
  pairingQr: string | null;
  phoneJid: string | null;
  lastError: string | null;
}

export interface Conversation {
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

export interface ConversationPage {
  items: Conversation[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Snapshot {
  settings: TenantSettings;
  runtime: Runtime;
  conversations: Conversation[];
  activity: TenantActivity[];
  notifications: TenantNotification[];
  usage: { requests: number; tokens: number };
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

export interface KnowledgeDocument {
  id: string;
  title: string;
  content: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessage {
  id: string;
  role: "contact" | "owner" | "ai";
  body: string;
  createdAt: string;
}

export interface LoginSession {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
}

export interface AiDraft {
  id: string;
  jid: string;
  displayName: string | null;
  body: string;
  model: string;
  latencyMs: number;
  createdAt: string;
}

export interface Escalation {
  id: string;
  jid: string | null;
  displayName: string | null;
  type: string;
  title: string;
  detail: string;
  data: Record<string, unknown>;
  status: "open" | "handled" | "ignored";
  createdAt: string;
  resolvedAt: string | null;
}

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  avatar: string | null;
  isSuspended: boolean;
  createdAt: string;
  whatsappStatus: Runtime["status"];
  phoneJid: string | null;
  aiEnabled: boolean;
  hasGeminiKey: boolean;
  conversations: number;
  messages24h: number;
  activeSessions: number;
  lastActivityAt: string | null;
}

export interface AdminActivity {
  id: string;
  action: string;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  userId: string | null;
  email: string | null;
  displayName: string | null;
  createdAt: string;
}

export interface AdminDashboard {
  overview: {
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
    uptimeSeconds: number;
    requestCount: number;
    errorCount: number;
    memoryMb: number;
    activeWorkers: number;
    database: string;
  };
  users: AdminUser[];
  activity: AdminActivity[];
  traffic: Array<{ hour: string; messages: number; aiMessages: number }>;
}
