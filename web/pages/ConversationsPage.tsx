import { useCallback, useEffect, useState } from "react";
import { api, post } from "../api.js";
import { EmptyState } from "../components/EmptyState.js";
import { Icon } from "../components/Icon.js";
import { SectionTitle } from "../components/SectionTitle.js";
import { useI18n } from "../lib/i18n.js";
import { initials } from "../lib/format.js";
import { pageCount } from "../lib/activity.js";
import type { ConversationPage, Snapshot } from "../types.js";
import { ConversationDrawer } from "../components/ConversationDrawer.js";

const pageSize = 10;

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
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"all" | "ai" | "human">("all");
  const [kind, setKind] = useState<"all" | "direct" | "group">("all");
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ConversationPage>({
    items: [],
    total: 0,
    page: 1,
    pageSize,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selected, setSelected] = useState<ConversationPage["items"][number] | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const params = new URLSearchParams({
        q: query,
        mode,
        kind,
        sort,
        page: String(page),
        pageSize: String(pageSize),
      });
      const next = await api<ConversationPage>(`/api/conversations?${params}`);
      setData(next);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, [kind, mode, page, query, sort]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(timer);
  }, [load, snapshot.conversations]);

  const pages = pageCount(data.total, pageSize);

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
              {data.total} chat
            </span>
          }
        />

        <div className="mt-6 grid gap-3 md:grid-cols-[minmax(180px,1fr)_150px_150px_150px]">
          <label className="input input-bordered flex items-center gap-2">
            <Icon name="search" className="size-4 text-base-content/40" />
            <input
              className="min-w-0 flex-1 bg-transparent text-xs outline-none"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder={t("searchConversations")}
            />
          </label>
          <select className="select select-bordered" value={mode} onChange={(event) => {
            setMode(event.target.value as typeof mode);
            setPage(1);
          }}>
            <option value="all">{t("allStatuses")}</option>
            <option value="ai">{t("guardedByAi")}</option>
            <option value="human">{t("manualOnly")}</option>
          </select>
          <select className="select select-bordered" value={kind} onChange={(event) => {
            setKind(event.target.value as typeof kind);
            setPage(1);
          }}>
            <option value="all">{t("allTypes")}</option>
            <option value="direct">{t("directChats")}</option>
            <option value="group">{t("groupChats")}</option>
          </select>
          <select className="select select-bordered" value={sort} onChange={(event) => {
            setSort(event.target.value as typeof sort);
            setPage(1);
          }}>
            <option value="recent">{t("mostRecent")}</option>
            <option value="name">{t("sortByName")}</option>
          </select>
        </div>

        {loadError ? (
          <EmptyState
            title={t("conversationLoadFailed")}
            detail={loadError}
            action={<button className="btn btn-sm btn-accent" onClick={() => void load()}>{t("retry")}</button>}
          />
        ) : loading ? (
          <div className="flex min-h-72 items-center justify-center">
            <span className="loading loading-dots loading-sm text-accent" />
          </div>
        ) : data.items.length === 0 ? (
          <EmptyState
            title={query || mode !== "all" || kind !== "all" ? t("noMatchingConversations") : t("noConversations")}
            detail={query || mode !== "all" || kind !== "all" ? t("changeConversationFilters") : t("noConversationsDetail")}
          />
        ) : (
          <>
            <div className="mt-7">
              <div className="hidden grid-cols-[minmax(220px,1fr)_150px_130px] border-b border-base-300 px-3 pb-3 text-[9px] font-bold uppercase tracking-[0.1em] text-base-content/35 md:grid">
                <span>{t("conversation")}</span>
                <span>{t("status")}</span>
                <span>{t("action")}</span>
              </div>
              {data.items.map((conversation) => (
                <div className="grid min-h-20 grid-cols-[1fr_auto] items-center gap-3 border-b border-base-200 py-4 last:border-0 hover:bg-base-200/30 md:grid-cols-[minmax(220px,1fr)_150px_130px] md:px-3" key={conversation.id}>
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-box bg-accent/10 text-[10px] font-bold text-accent">
                      {initials(conversation.displayName ?? conversation.jid)}
                    </span>
                    <div className="min-w-0">
                      <strong className="block truncate text-sm">{conversation.displayName ?? t("whatsappContact")}</strong>
                      <p className="mt-1 text-[10px] text-base-content/40">{conversation.jid.split("@")[0]}</p>
                      {conversation.lastMessagePreview && (
                        <p className="mt-1 max-w-lg truncate text-[10px] text-base-content/45">{conversation.lastMessagePreview}</p>
                      )}
                      {conversation.lastMessageAt && (
                        <time className="mt-1 block text-[9px] text-base-content/30">{new Date(conversation.lastMessageAt).toLocaleString()}</time>
                      )}
                    </div>
                  </div>
                  <span className={`flex items-center gap-2 text-[10px] font-semibold max-md:pl-13 ${conversation.mode === "ai" ? "text-success" : "text-base-content/45"}`}>
                    <i className={`status size-2 ${conversation.mode === "ai" ? "status-success" : "status-neutral"}`} />
                    {conversation.needsReview ? t("requiresHumanReview") : conversation.mode === "ai" ? t("guardedByAi") : "Manual"}
                  </span>
                  <div className="flex justify-end">
                    <button
                      className="btn btn-ghost btn-sm px-1 text-[10px] max-sm:btn-square"
                      disabled={!snapshot.settings.globalAiEnabled || busy}
                      onClick={async () => {
                        const succeeded = await run(() =>
                          post(`/api/chats/${encodeURIComponent(conversation.jid)}`, {
                            enabled: conversation.mode !== "ai",
                          }),
                        );
                        if (succeeded) await load();
                      }}
                    >
                      <span className="max-sm:hidden">
                        {conversation.mode === "ai" ? t("takeOver") : t("activateAi")}
                      </span>
                      <Icon name="chevron" className="size-4" />
                    </button>
                    <button
                      className="btn btn-ghost btn-square btn-sm"
                      onClick={() => setSelected(conversation)}
                      type="button"
                      aria-label={t("openConversation")}
                    >
                      <Icon name="chat" className="size-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-base-300 py-4">
              <span className="text-[10px] text-base-content/40">
                {t("page")} {data.page} / {pages}
              </span>
              <div className="join">
                <button className="btn btn-sm join-item" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>
                  {t("previous")}
                </button>
                <button className="btn btn-sm join-item" disabled={page >= pages || loading} onClick={() => setPage((value) => value + 1)}>
                  {t("next")}
                </button>
              </div>
            </div>
          </>
        )}
      </article>
      {selected && (
        <ConversationDrawer
          conversation={selected}
          onClose={() => setSelected(null)}
          onSnapshot={() => void load()}
        />
      )}
    </section>
  );
}
