import { post } from "../api.js";
import { EmptyState } from "../components/EmptyState.js";
import { Icon } from "../components/Icon.js";
import { SectionTitle } from "../components/SectionTitle.js";
import { initials } from "../lib/format.js";
import type { Snapshot } from "../types.js";
import { useI18n } from "../lib/i18n.js";

export function ConversationsPage({
  snapshot,
  busy,
  run,
}: {
  snapshot: Snapshot;
  busy: boolean;
  run: (action: () => Promise<Snapshot>) => Promise<boolean>;
}) {
  const { t } = useI18n();
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-5 xl:flex-row xl:items-end xl:gap-12">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">{t("recentActivity")}</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">{t("conversationsTitle")}</h2>
        </div>
        <p className="max-w-sm text-xs leading-6 text-base-content/55">
          {t("conversationsDesc")}
        </p>
      </div>

      <article className="card card-border overflow-hidden bg-base-100 p-5 pb-2 shadow-xs sm:p-7 sm:pb-2">
        <SectionTitle
          eyebrow={t("conversationList")}
          title={t("contactsGroups")}
          action={
            <span className="badge badge-ghost border border-base-300">
              {snapshot.conversations.length} chat
            </span>
          }
        />

        {snapshot.conversations.length === 0 ? (
          <EmptyState
            title={t("noConversations")}
            detail={t("noConversationsDetail")}
          />
        ) : (
          <div className="mt-7">
            <div className="hidden grid-cols-[minmax(220px,1fr)_150px_130px] border-b border-base-300 px-3 pb-3 text-[9px] font-bold uppercase tracking-[0.1em] text-base-content/35 md:grid">
              <span>{t("conversation")}</span>
              <span>{t("status")}</span>
              <span>{t("action")}</span>
            </div>
            {snapshot.conversations.map((conversation) => (
              <div className="grid min-h-20 grid-cols-[1fr_auto] items-center gap-3 border-b border-base-200 py-4 last:border-0 hover:bg-base-200/30 md:grid-cols-[minmax(220px,1fr)_150px_130px] md:px-3" key={conversation.id}>
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-box bg-accent/10 text-[10px] font-bold text-accent">
                    {initials(conversation.displayName ?? conversation.jid)}
                  </span>
                  <div className="min-w-0">
                    <strong className="block truncate text-sm">{conversation.displayName ?? t("whatsappContact")}</strong>
                    <p className="mt-1 text-[10px] text-base-content/40">{conversation.jid.split("@")[0]}</p>
                  </div>
                </div>
                <span className={`flex items-center gap-2 text-[10px] font-semibold max-md:pl-13 ${conversation.mode === "ai" ? "text-success" : "text-base-content/45"}`}>
                  <i className={`status size-2 ${conversation.mode === "ai" ? "status-success" : "status-neutral"}`} />
                  {conversation.mode === "ai" ? t("guardedByAi") : "Manual"}
                </span>
                <button
                  className="btn btn-ghost btn-sm justify-end px-1 text-[10px] max-sm:btn-square"
                  disabled={!snapshot.settings.globalAiEnabled || busy}
                  onClick={() =>
                    void run(() =>
                      post(`/api/chats/${encodeURIComponent(conversation.jid)}`, {
                        enabled: conversation.mode !== "ai",
                      }),
                    )
                  }
                >
                  <span className="max-sm:hidden">
                    {conversation.mode === "ai" ? t("takeOver") : t("activateAi")}
                  </span>
                  <Icon name="chevron" className="size-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </article>
    </section>
  );
}
