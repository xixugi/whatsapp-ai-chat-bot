import { QRCodeSVG } from "qrcode.react";
import type { Snapshot } from "../types.js";
import { ConnectionPill } from "./ConnectionPill.js";
import { EmptyState } from "./EmptyState.js";
import { SectionTitle } from "./SectionTitle.js";

export function WhatsAppCard({
  snapshot,
  onPair,
  onDisconnect,
  busy,
}: {
  snapshot: Snapshot;
  onPair: () => void;
  onDisconnect: () => void;
  busy: boolean;
}) {
  const { runtime } = snapshot;
  return (
    <div className="card h-full bg-base-100 shadow transition-all duration-300 hover:shadow-xl">
      <div className="card-body">
        <SectionTitle
          eyebrow="Perangkat"
          title="WhatsApp"
          action={<ConnectionPill status={runtime.status} />}
        />

        {runtime.lastError && runtime.status === "connected" && (
          <div role="alert" className="alert alert-error alert-sm">
            <span>{runtime.lastError}</span>
          </div>
        )}

        {runtime.status === "pairing" && runtime.pairingQr ? (
          <div className="flex flex-col items-center gap-5 py-3">
            <div className="card w-fit max-w-full border border-base-300 bg-white p-4 shadow-inner">
              <QRCodeSVG
                value={runtime.pairingQr}
                size={260}
                level="M"
                marginSize={4}
                className="h-auto max-w-full"
              />
            </div>
            <div className="w-full">
              <p className="font-bold">Scan QR di ponsel</p>
              <ol className="steps steps-vertical mt-3 w-full">
                <li className="step step-primary">Perangkat tertaut</li>
                <li className="step step-primary">Tautkan perangkat</li>
                <li className="step">Scan kode ini</li>
              </ol>
            </div>
          </div>
        ) : runtime.status === "connected" ? (
          <div className="alert mt-4 bg-success/10">
            <div className="btn btn-success btn-square btn-sm pointer-events-none">◫</div>
            <div className="min-w-0 flex-1">
              <p className="font-bold">Terhubung</p>
              <p className="truncate text-xs opacity-60">
                {runtime.phoneJid ?? "Nomor WhatsApp aktif"}
              </p>
            </div>
            <button
              className="btn btn-ghost btn-sm text-error"
              disabled={busy}
              onClick={onDisconnect}
            >
              Putuskan
            </button>
          </div>
        ) : (
          <EmptyState
            title={runtime.status === "connecting" ? "Menghubungkan…" : "Belum terhubung"}
            detail={runtime.lastError ?? "Hubungkan nomor WhatsApp dari dashboard."}
            action={
              <button className="btn btn-primary" disabled={busy} onClick={onPair}>
                {busy && <span className="loading loading-spinner" />}
                Tampilkan QR
              </button>
            }
          />
        )}
      </div>
    </div>
  );
}
