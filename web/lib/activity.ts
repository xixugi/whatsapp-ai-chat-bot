import type { TenantActivity } from "../types.js";
import type { WebhookLog } from "../components/WebhookLogPanel.js";

const failureEvents = new Set(["ai_reply_failed", "whatsapp_reconnect_failed"]);
const warningEvents = new Set([
  "whatsapp_disconnected",
  "chat_takeover_changed",
  "global_takeover_changed",
  "message_history_deleted",
]);

export function activityToLog(activity: TenantActivity): WebhookLog {
  return {
    id: activity.id,
    event: activity.action,
    status: failureEvents.has(activity.action)
      ? "error"
      : warningEvents.has(activity.action)
        ? "warning"
        : "success",
    createdAt: new Date(activity.createdAt).toLocaleString(),
  };
}

export function pageCount(total: number, pageSize: number) {
  return Math.max(1, Math.ceil(total / pageSize));
}
