export function ConnectionPill({ status }: { status: string }) {
  const connected = status === "connected";
  return (
    <div className={`badge gap-2 ${connected ? "badge-success" : "badge-ghost"}`}>
      <span
        className={`status ${
          connected ? "status-success animate-pulse" : "status-neutral"
        }`}
      />
      {connected
        ? "WhatsApp terhubung"
        : status === "pairing"
          ? "Menunggu scan QR"
          : "Belum terhubung"}
    </div>
  );
}
