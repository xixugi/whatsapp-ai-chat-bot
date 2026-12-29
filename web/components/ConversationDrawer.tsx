import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useI18n } from "../lib/i18n.js";
import type {
  Conversation,
  ConversationMessage,
  Snapshot,
} from "../types.js";
import { Icon } from "./Icon.js";
import { ContactRulePanel } from "./ContactRulePanel.js";

export function ConversationDrawer({
  conversation,
  onClose,
  onSnapshot,
}: {
  conversation: Conversation;
  onClose: () => void;
  onSnapshot: (snapshot: Snapshot) => void;
}) {
  const { t } = useI18n();
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void api<{ items: ConversationMessage[] }>(
      `/api/conversations/${encodeURIComponent(conversation.jid)}/messages`,
    )
      .then((result) => setMessages(result.items))
      .catch((caught) => setError(caught instanceof Error ? caught.message : String(caught)));
  }, [conversation.jid]);

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const snapshot = await api<Snapshot>(
        `/api/conversations/${encodeURIComponent(conversation.jid)}/messages`,
        {
          method: "POST",
          body: JSON.stringify({ text }),
        },
      );
      onSnapshot(snapshot);
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "owner",
          body: text,
          createdAt: new Date().toISOString(),
        },
      ]);
      setText("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-neutral/40">
      <button className="absolute inset-0" aria-label={t("close")} onClick={onClose} type="button" />
      <aside className="relative flex h-full w-full max-w-lg flex-col bg-base-100 shadow-xl">
        <header className="flex items-center justify-between border-b border-base-300 p-4">
          <div>
            <h3 className="font-semibold">{conversation.displayName ?? t("whatsappContact")}</h3>
            <p className="mt-1 font-mono text-[9px] text-base-content/40">{conversation.jid}</p>
          </div>
          <button className="btn btn-ghost btn-square btn-sm" onClick={onClose} type="button">
            <Icon name="chevron" className="rotate-180" />
          </button>
        </header>
        {conversation.needsReview && (
          <div role="alert" className="alert alert-warning m-3 text-xs">
            <Icon name="check" className="size-4" />
            <span>{t("requiresHumanReview")}: {conversation.reviewReason ?? "sensitive"}</span>
          </div>
        )}
        <div className="flex flex-1 flex-col gap-3 overflow-auto p-4">
          {messages.map((message) => (
            <div
              className={`chat ${message.role === "contact" ? "chat-start" : "chat-end"}`}
              key={message.id}
            >
              <div className={`chat-bubble text-sm ${message.role === "ai" ? "chat-bubble-accent" : ""}`}>
                {message.body}
              </div>
              <time className="chat-footer mt-1 text-[9px] opacity-40">
                {message.role} · {new Date(message.createdAt).toLocaleString()}
              </time>
            </div>
          ))}
        </div>
        {error && <div role="alert" className="alert alert-error m-3 text-xs">{error}</div>}
        <ContactRulePanel conversation={conversation} />
        <form
          className="flex gap-2 border-t border-base-300 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <textarea
            className="textarea textarea-bordered min-h-14 flex-1 text-sm"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={t("manualReplyPlaceholder")}
            maxLength={4000}
          />
          <button className="btn btn-accent self-end" disabled={busy || !text.trim()}>
            {busy ? <span className="loading loading-spinner loading-xs" /> : <Icon name="arrow" className="size-4" />}
          </button>
        </form>
      </aside>
    </div>
  );
}
