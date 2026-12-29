import { WhatsAppStatus, type WhatsAppState } from "./WhatsAppStatus.js";

export function ConnectionPill({ status }: { status: WhatsAppState }) {
  return <WhatsAppStatus status={status} compact />;
}
