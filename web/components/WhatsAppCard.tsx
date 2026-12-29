import { QRCodeSVG } from "qrcode.react";
import type { Snapshot } from "../types.js";
import { ConnectionPill } from "./ConnectionPill.js";
import { EmptyState } from "./EmptyState.js";
import { Icon } from "./Icon.js";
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
    <article className="card card-border min-h-[420px] bg-base-100 p-6 shadow-xs">
      <SectionTitle
        eyebrow="Perangkat"
        title="WhatsApp"
        action={<ConnectionPill status={runtime.status} />}
      />

      {runtime.lastError && (
        <div role="alert" className="alert alert-error mt-4 text-xs">{runtime.lastError}</div>
      )}

      {runtime.status === "pairing" && runtime.pairingQr ? (
        <div className="mt-5 flex flex-col items-center gap-5">
          <div className="rounded-box border border-base-300 bg-white p-3">
            <QRCodeSVG
              value={runtime.pairingQr}
              size={240}
              level="M"
              marginSize={3}
              className="h-auto max-w-full"
            />
          </div>
          <div className="w-full">
            <h4 className="font-semibold">Scan QR dari ponsel</h4>
            <ol className="steps steps-vertical mt-3 w-full text-left text-[10px]">
              <li className="step step-primary">Buka WhatsApp</li>
              <li className="step step-primary">Perangkat tertaut</li>
              <li className="step">Tautkan dan scan</li>
            </ol>
          </div>
        </div>
      ) : runtime.status === "connected" ? (
        <div className="mt-10 flex flex-wrap items-center gap-4 rounded-box border border-success/20 bg-success/5 p-4">
          <span className="grid size-11 place-items-center rounded-xl bg-success/15 text-success"><Icon name="phone" /></span>
          <div className="min-w-0 flex-1">
            <span className="text-[9px] text-base-content/45">Nomor aktif</span>
            <strong className="block truncate text-sm">{runtime.phoneJid?.split("@")[0] ?? "WhatsApp terhubung"}</strong>
            <p className="text-[9px] text-base-content/45">Sinkronisasi perangkat berjalan normal.</p>
          </div>
          <button className="btn btn-ghost btn-sm text-error" disabled={busy} onClick={onDisconnect}>
            Putuskan
          </button>
        </div>
      ) : (
        <EmptyState
          title={runtime.status === "connecting" ? "Menghubungkan..." : "Belum ada perangkat"}
          detail="Tautkan nomor WhatsApp untuk mulai menerima dan mengelola percakapan."
          action={
            <button className="btn btn-outline btn-sm" disabled={busy} onClick={onPair}>
              <Icon name="phone" className="size-4" />
              {busy ? "Menyiapkan..." : "Tampilkan kode QR"}
            </button>
          }
        />
      )}
    </article>
  );
}
