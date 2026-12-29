import { QrCode, Smartphone } from "lucide-react";
import { useI18n } from "../lib/i18n.js";

export type WhatsAppState = "disconnected" | "pairing" | "connecting" | "connected";

export function WhatsAppStatus({
  status,
  compact = false,
}: {
  status: WhatsAppState;
  compact?: boolean;
}) {
  const connected = status === "connected";
  const pairing = status === "pairing";
  const { t } = useI18n();
  const labels: Record<WhatsAppState, string> = {
    disconnected: t("disconnected"),
    pairing: "QR",
    connecting: t("connecting").replace("...", ""),
    connected: t("waConnected"),
  };

  return (
    <div
      className={`badge gap-2 border px-3 py-3 text-[11px] font-semibold ${
        connected
          ? "border-whatsapp/25 bg-whatsapp/10 text-whatsapp"
          : pairing
            ? "badge-warning badge-soft"
            : "border-base-300 bg-base-100 text-base-content/50"
      }`}
    >
      {status === "connecting" ? (
        <span className="loading loading-spinner loading-xs" />
      ) : pairing ? (
        <QrCode aria-hidden="true" className="size-3.5" />
      ) : (
        <Smartphone aria-hidden="true" className="size-3.5" />
      )}
      {!compact && labels[status]}
      {compact && (connected ? "Online" : pairing ? "QR" : "Offline")}
    </div>
  );
}
