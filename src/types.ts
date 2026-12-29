export type ChatMode = "human" | "ai";
export type ConversationRole = "contact" | "owner" | "ai";

export interface ConversationMessage {
  role: ConversationRole;
  text: string;
  timestamp: number;
}

export interface ConversationState {
  jid: string;
  name?: string;
  mode: ChatMode;
  manualOverride: boolean;
  takeoverUntil?: number;
  lastHumanAt?: number;
  lastAiAt?: number;
  messages: ConversationMessage[];
  updatedAt: number;
}

export interface PersistedState {
  version: 1;
  globalAiEnabled: boolean;
  globalActivatedAt?: number;
  conversations: Record<string, ConversationState>;
}

export interface PublicState {
  globalAiEnabled: boolean;
  takeoverActive: boolean;
  globalActivatedAt?: number;
  conversations: Array<ConversationState & { effectiveMode: ChatMode }>;
}

export interface RuntimeStatus {
  connected: boolean;
  pairingRequired: boolean;
  qrCode?: string;
  phone?: string;
  lastEventAt?: number;
}
