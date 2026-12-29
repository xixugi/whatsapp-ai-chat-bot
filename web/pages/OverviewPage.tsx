import { post } from "../api.js";
import { Icon } from "../components/Icon.js";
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
    <section className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-5 xl:flex-row xl:items-end xl:gap-12">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">Ringkasan workspace</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">Pantau semuanya tanpa kehilangan kendali.</h2>
        </div>
        <p className="max-w-sm text-xs leading-6 text-base-content/55">
          Aktifkan bantuan AI saat dibutuhkan. Balasan manual selalu menjadi
          prioritas untuk setiap percakapan.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <article className="card card-border min-h-28 bg-base-100 shadow-xs">
          <div className="card-body grid grid-cols-[auto_1fr_auto] items-center gap-4 p-5">
            <span className="grid size-10 place-items-center rounded-box bg-accent/10 text-accent"><Icon name="chat" /></span>
            <div><p className="text-[10px] font-semibold text-base-content/45">Percakapan terlihat</p><strong className="mt-1 block text-3xl font-semibold tracking-tight">{String(snapshot.conversations.length).padStart(2, "0")}</strong></div>
            <span className="self-end text-[9px] text-base-content/40">Semua chat</span>
          </div>
        </article>
        <article className="card card-border min-h-28 bg-base-100 shadow-xs">
          <div className="card-body grid grid-cols-[auto_1fr_auto] items-center gap-4 p-5">
            <span className="grid size-10 place-items-center rounded-box bg-accent/10 text-accent"><Icon name="spark" /></span>
            <div><p className="text-[10px] font-semibold text-base-content/45">Sedang dijaga AI</p><strong className="mt-1 block text-3xl font-semibold tracking-tight">{String(activeChats).padStart(2, "0")}</strong></div>
            <span className="self-end text-[9px] text-base-content/40">{snapshot.settings.globalAiEnabled ? "Mode aktif" : "Mode diam"}</span>
          </div>
        </article>
        <article className="card card-border min-h-28 bg-base-100 shadow-xs">
          <div className="card-body grid grid-cols-[auto_1fr_auto] items-center gap-4 p-5">
            <span className="grid size-10 place-items-center rounded-box bg-whatsapp/10 text-whatsapp"><Icon name="phone" /></span>
            <div><p className="text-[10px] font-semibold text-base-content/45">Status perangkat</p><strong className="mt-1 block text-xl font-semibold">{snapshot.runtime.status === "connected" ? "Online" : "Offline"}</strong></div>
            <span className={`self-end text-[9px] ${snapshot.runtime.status === "connected" ? "text-success" : "text-base-content/40"}`}>
              {snapshot.runtime.status === "connected" ? "Siap menerima" : "Belum terhubung"}
            </span>
          </div>
        </article>
      </div>

      <div className="grid items-stretch gap-3 xl:grid-cols-[1.45fr_.8fr]">
        <article className="card min-h-[420px] bg-neutral text-neutral-content shadow-xs">
          <div className="card-body justify-between p-6 sm:p-8">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] opacity-65">
              {snapshot.settings.globalAiEnabled ? "Takeover aktif" : "Kendali manual"}
            </span>
            <span className="flex items-center gap-2 text-[10px] opacity-55">
              <i className={`status size-2 ${snapshot.settings.globalAiEnabled ? "status-success" : "status-neutral"}`} />
              {snapshot.settings.globalAiEnabled ? "AI menjaga" : "AI menunggu"}
            </span>
          </div>
          <div className="my-10">
            <h3 className="max-w-2xl text-4xl font-medium leading-[1.08] tracking-[-0.04em] xl:text-5xl">
              {snapshot.settings.globalAiEnabled
                ? "AI sedang menjaga pesanmu."
                : "Kamu masih memegang kendali penuh."}
            </h3>
            <p className="mt-5 max-w-xl text-sm leading-7 opacity-55">
              {snapshot.settings.globalAiEnabled
                ? "Percakapan yang diizinkan akan dijawab mengikuti persona workspace. Kamu bisa pause chat kapan saja."
                : "Aktifkan mode BRB untuk meneruskan percakapan yang diizinkan ke AI, sementara percakapan lain tetap aman."}
            </p>
          </div>
          <div className="flex flex-col justify-between gap-5 border-t border-current/10 pt-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-[10px] opacity-50">
              <Icon name="check" className="size-4 text-success" />
              Balasan manual selalu diprioritaskan
            </div>
            <button
              className={`btn border-0 shadow-none sm:min-w-52 sm:justify-between ${snapshot.settings.globalAiEnabled ? "btn-error" : "btn-success"}`}
              disabled={busy}
              onClick={() =>
                void run(
                  () => post("/api/takeover", { enabled: !snapshot.settings.globalAiEnabled }),
                  snapshot.settings.globalAiEnabled
                    ? "Takeover dimatikan. Kamu kembali."
                    : "Mode BRB aktif.",
                )
              }
            >
              <span>
                {snapshot.settings.globalAiEnabled
                  ? "Pause seluruh takeover"
                  : "Aktifkan mode BRB"}
              </span>
              <Icon name="arrow" className="size-4" />
            </button>
          </div>
          </div>
        </article>

        <WhatsAppCard
          snapshot={snapshot}
          busy={busy}
          onPair={() => void run(() => post("/api/whatsapp/pair", {}), "Menyiapkan QR WhatsApp...")}
          onDisconnect={() => {
            if (confirm("Putuskan WhatsApp dari workspace ini?")) {
              void run(() => post("/api/whatsapp/disconnect", {}));
            }
          }}
        />
      </div>
    </section>
  );
}
