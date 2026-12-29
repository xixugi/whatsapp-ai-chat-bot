import { post } from "../api.js";
import { WhatsAppCard } from "../components/WhatsAppCard.js";
import type { Snapshot } from "../types.js";

export function OverviewPage({
  snapshot,
  busy,
  run,
}: {
  snapshot: Snapshot;
  busy: boolean;
  run: (action: () => Promise<Snapshot>, message?: string) => Promise<void>;
}) {
  const activeChats = snapshot.conversations.filter(
    (conversation) => conversation.mode === "ai",
  ).length;

  return (
    <section className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
      <div className="card overflow-hidden bg-neutral text-neutral-content shadow-xl transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl motion-reduce:transform-none">
        <div className="card-body justify-between gap-10">
          <div>
            <p className="badge badge-primary badge-outline mb-4">
              {snapshot.settings.globalAiEnabled ? "Mode BRB aktif" : "Mode manual"}
            </p>
            <h2 className="max-w-xl text-3xl font-bold lg:text-5xl">
              {snapshot.settings.globalAiEnabled
                ? "AI sedang menjaga pesanmu."
                : "Kamu masih pegang kendali."}
            </h2>
            <p className="mt-5 max-w-xl text-base-100/65">
              Balasan manual selalu diprioritaskan. Saat kamu membalas satu chat,
              hanya chat itu yang kembali ke mode manual.
            </p>
          </div>

          <div className="stats stats-vertical w-full bg-base-100/10 text-neutral-content shadow sm:stats-horizontal">
            <div className="stat">
              <div className="stat-title text-neutral-content/50">Chat terlihat</div>
              <div className="stat-value text-primary">{snapshot.conversations.length}</div>
            </div>
            <div className="stat">
              <div className="stat-title text-neutral-content/50">Dijaga AI</div>
              <div className="stat-value">{activeChats}</div>
            </div>
            <div className="stat">
              <div className="stat-title text-neutral-content/50">Perangkat</div>
              <div className="stat-value text-2xl">
                {snapshot.runtime.status === "connected" ? "Online" : "Offline"}
              </div>
            </div>
          </div>

          <button
            className={`btn btn-lg transition-transform hover:scale-[1.01] ${
              snapshot.settings.globalAiEnabled ? "btn-error" : "btn-primary"
            }`}
            disabled={busy}
            onClick={() =>
              void run(
                () =>
                  post("/api/takeover", {
                    enabled: !snapshot.settings.globalAiEnabled,
                  }),
                snapshot.settings.globalAiEnabled
                  ? "Takeover dimatikan. Kamu kembali."
                  : "Mode BRB aktif.",
              )
            }
          >
            {busy && <span className="loading loading-spinner" />}
            {snapshot.settings.globalAiEnabled
              ? "Saya kembali — pause semua"
              : "Saya BRB — aktifkan AI"}
          </button>
        </div>
      </div>

      <WhatsAppCard
        snapshot={snapshot}
        busy={busy}
        onPair={() =>
          void run(
            () => post("/api/whatsapp/pair", {}),
            "Menyiapkan QR WhatsApp…",
          )
        }
        onDisconnect={() => {
          if (confirm("Putuskan WhatsApp dari workspace ini?")) {
            void run(() => post("/api/whatsapp/disconnect", {}));
          }
        }}
      />
    </section>
  );
}
