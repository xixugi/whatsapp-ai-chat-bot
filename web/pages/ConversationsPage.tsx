import { post } from "../api.js";
import { EmptyState } from "../components/EmptyState.js";
import { SectionTitle } from "../components/SectionTitle.js";
import { initials } from "../lib/format.js";
import type { Snapshot } from "../types.js";

export function ConversationsPage({
  snapshot,
  busy,
  run,
}: {
  snapshot: Snapshot;
  busy: boolean;
  run: (action: () => Promise<Snapshot>) => Promise<void>;
}) {
  return (
    <section className="card bg-base-100 shadow">
      <div className="card-body">
        <SectionTitle
          eyebrow="Aktivitas terbaru"
          title="Percakapan"
          action={
            <div className="badge badge-primary badge-outline">
              {snapshot.conversations.length} chat
            </div>
          }
        />

        {snapshot.conversations.length === 0 ? (
          <EmptyState
            title="Belum ada percakapan"
            detail="Pesan masuk akan tampil setelah WhatsApp terhubung."
          />
        ) : (
          <div className="mt-3 divide-y divide-base-300">
            {snapshot.conversations.map((conversation) => (
              <div
                className="flex flex-wrap items-center gap-3 py-4 transition-colors hover:bg-base-200/60"
                key={conversation.id}
              >
                <div className="avatar placeholder">
                  <div className="w-11 rounded-xl bg-primary/10 text-primary">
                    <span className="text-xs font-bold">
                      {initials(conversation.displayName ?? conversation.jid)}
                    </span>
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {conversation.displayName ?? "Kontak WhatsApp"}
                  </p>
                  <p className="truncate text-xs text-base-content/55">
                    {conversation.jid}
                  </p>
                </div>
                <div
                  className={`badge ${
                    conversation.mode === "ai" ? "badge-success" : "badge-ghost"
                  }`}
                >
                  {conversation.mode === "ai" ? "AI" : "MANUAL"}
                </div>
                <button
                  className="btn btn-sm transition-transform hover:scale-105"
                  disabled={!snapshot.settings.globalAiEnabled || busy}
                  onClick={() =>
                    void run(() =>
                      post(`/api/chats/${encodeURIComponent(conversation.jid)}`, {
                        enabled: conversation.mode !== "ai",
                      }),
                    )
                  }
                >
                  {conversation.mode === "ai" ? "Pause" : "Resume"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
