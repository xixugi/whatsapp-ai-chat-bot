export interface User {
  id: string;
  email: string;
  displayName: string;
  providers: {
    password: boolean;
    google: boolean;
  };
}

export interface TenantSettings {
  geminiKeyConfigured: boolean;
  geminiModel: string;
  systemPrompt: string;
  globalAiEnabled: boolean;
  autoPauseOnHumanReply: boolean;
  allowGroups: boolean;
  messageDebounceMs: number;
  maxContextMessages: number;
  allowedJids: string[];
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
}

export interface Snapshot {
  settings: TenantSettings;
  runtime: Runtime;
  conversations: Conversation[];
}
