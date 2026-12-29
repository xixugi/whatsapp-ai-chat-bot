import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useI18n } from "../lib/i18n.js";
import type { KnowledgeDocument } from "../types.js";
import { SectionTitle } from "./SectionTitle.js";

export function KnowledgeBasePanel() {
  const { t } = useI18n();
  const [items, setItems] = useState<KnowledgeDocument[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [editing, setEditing] = useState<KnowledgeDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    const result = await api<{ items: KnowledgeDocument[] }>("/api/knowledge");
    setItems(result.items);
  }

  useEffect(() => {
    void load().catch((caught) => setError(caught instanceof Error ? caught.message : String(caught)));
  }, []);

  async function save() {
    setBusy(true);
    setError("");
    try {
      await api("/api/knowledge", {
        method: "PUT",
        body: JSON.stringify({
          id: editing?.id,
          title,
          content,
          enabled: editing?.enabled ?? true,
        }),
      });
      setTitle("");
      setContent("");
      setEditing(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
      <SectionTitle eyebrow={t("knowledge")} title={t("knowledgeBase")} />
      {error && <div role="alert" className="alert alert-error mt-4 text-xs">{error}</div>}
      <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="flex flex-col gap-3">
          {items.map((item) => (
            <div className="rounded-box border border-base-300 p-3" key={item.id}>
              <div className="flex items-center justify-between gap-3">
                <strong className="truncate text-sm">{item.title}</strong>
                <span className={`badge badge-xs ${item.enabled ? "badge-success" : "badge-ghost"}`}>
                  {item.enabled ? t("active") : t("disabled")}
                </span>
              </div>
              <p className="mt-2 line-clamp-2 text-[10px] leading-4 text-base-content/50">{item.content}</p>
              <div className="mt-3 flex gap-2">
                <button className="btn btn-ghost btn-xs" onClick={() => {
                  setEditing(item);
                  setTitle(item.title);
                  setContent(item.content);
                }} type="button">{t("edit")}</button>
                <button className="btn btn-ghost btn-xs text-warning" onClick={async () => {
                  await api(`/api/knowledge/${item.id}`, { method: "DELETE" });
                  await load();
                }} type="button">{t("delete")}</button>
              </div>
            </div>
          ))}
          {items.length === 0 && <p className="py-8 text-center text-xs text-base-content/40">{t("noKnowledge")}</p>}
        </div>
        <div className="flex flex-col gap-3">
          <input className="input input-bordered" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("documentTitle")} maxLength={120} />
          <textarea className="textarea textarea-bordered min-h-72" value={content} onChange={(event) => setContent(event.target.value)} placeholder={t("documentContent")} maxLength={20000} />
          <div className="flex justify-end gap-2">
            {editing && <button className="btn btn-ghost btn-sm" onClick={() => {
              setEditing(null);
              setTitle("");
              setContent("");
            }} type="button">{t("cancel")}</button>}
            <button className="btn btn-accent btn-sm" disabled={busy || !title.trim() || !content.trim()} onClick={() => void save()} type="button">
              {busy ? t("saving") : t("saveDocument")}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
