import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useI18n } from "../lib/i18n.js";
import type { Conversation, KnowledgeDocument } from "../types.js";

export function ContactRulePanel({ conversation }: { conversation: Conversation }) {
  const { t } = useI18n();
  const [replyMode, setReplyMode] = useState<"inherit" | "auto" | "manual" | "approval">("inherit");
  const [persona, setPersona] = useState("");
  const [interval, setIntervalValue] = useState(0);
  const [documentIds, setDocumentIds] = useState<string[]>([]);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [diagnostic, setDiagnostic] = useState<{ current: { reason: string } } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function load() {
    const [diagnostics, knowledge] = await Promise.all([
      api<{
        current: { reason: string };
        rule: {
          replyMode: typeof replyMode;
          customPersona: string | null;
          knowledgeDocumentIds: string[];
          replyIntervalSeconds: number;
        } | null;
      }>(`/api/conversations/${encodeURIComponent(conversation.jid)}/diagnostic`),
      api<{ items: KnowledgeDocument[] }>("/api/knowledge"),
    ]);
    setDiagnostic(diagnostics);
    setDocuments(knowledge.items);
    setReplyMode(conversation.replyMode ?? "inherit");
    if (diagnostics.rule) {
      setPersona(diagnostics.rule.customPersona ?? "");
      setDocumentIds(diagnostics.rule.knowledgeDocumentIds);
      setIntervalValue(diagnostics.rule.replyIntervalSeconds);
    }
  }

  useEffect(() => {
    void load();
  }, [conversation.jid, conversation.replyMode]);

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      await api(`/api/conversations/${encodeURIComponent(conversation.jid)}/rule`, {
        method: "PUT",
        body: JSON.stringify({
          replyMode,
          customPersona: persona.trim() || null,
          knowledgeDocumentIds: documentIds,
          replyIntervalSeconds: interval,
        }),
      });
      await load();
      setMessage(t("contactRuleSaved"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 border-t border-base-300 p-4">
      <details className="collapse collapse-arrow border border-base-300 bg-base-200/30">
        <summary className="collapse-title text-sm font-semibold">{t("contactRules")}</summary>
        <div className="collapse-content flex flex-col gap-3 pt-2">
          <label className="form-control gap-1.5">
            <span className="label-text">{t("replyMode")}</span>
            <select className="select select-bordered select-sm" value={replyMode} onChange={(event) => setReplyMode(event.target.value as typeof replyMode)}>
              <option value="inherit">{t("inheritDefault")}</option>
              <option value="auto">{t("automatic")}</option>
              <option value="manual">{t("manualOnly")}</option>
              <option value="approval">{t("approvalMode")}</option>
            </select>
          </label>
          <label className="form-control gap-1.5">
            <span className="label-text">{t("customPersona")}</span>
            <textarea className="textarea textarea-bordered min-h-24 text-xs" value={persona} onChange={(event) => setPersona(event.target.value)} />
          </label>
          <label className="form-control gap-1.5">
            <span className="label-text">{t("replyInterval")}</span>
            <div className="join">
              <input className="input input-bordered input-sm join-item w-full" type="number" min={0} max={86400} value={interval} onChange={(event) => setIntervalValue(Number(event.target.value))} />
              <span className="join-item flex items-center bg-base-200 px-3 text-[10px]">{t("seconds")}</span>
            </div>
          </label>
          <div>
            <span className="label-text">{t("knowledgeForContact")}</span>
            <div className="mt-2 flex max-h-28 flex-col gap-1 overflow-auto">
              {documents.map((document) => {
                const allSelected = documentIds.length === 0;
                return (
                  <label className="label cursor-pointer justify-start gap-2 py-1" key={document.id}>
                    <input className="checkbox checkbox-xs checkbox-accent" type="checkbox" checked={allSelected || documentIds.includes(document.id)} onChange={(event) => {
                      const allIds = documentIds.length ? documentIds : documents.map((item) => item.id);
                      setDocumentIds(event.target.checked
                        ? [...new Set([...allIds, document.id])]
                        : allIds.filter((id) => id !== document.id));
                    }} />
                    <span className="label-text text-[10px]">{document.title}</span>
                  </label>
                );
              })}
            </div>
            <p className="mt-1 text-[9px] text-base-content/40">{t("knowledgeAllWhenEmpty")}</p>
          </div>
          <button className="btn btn-accent btn-sm" disabled={busy} onClick={() => void save()} type="button">
            {busy ? t("saving") : t("saveRule")}
          </button>
          {message && <p className="text-[10px] text-success">{message}</p>}
        </div>
      </details>
      <div className="rounded-box border border-base-300 p-3">
        <span className="text-[9px] font-bold uppercase tracking-widest text-base-content/35">{t("aiDiagnostic")}</span>
        <p className="mt-2 font-mono text-xs text-accent">{diagnostic?.current.reason ?? "loading"}</p>
      </div>
    </div>
  );
}
