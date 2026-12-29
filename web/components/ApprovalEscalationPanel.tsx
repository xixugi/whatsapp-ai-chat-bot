import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useI18n } from "../lib/i18n.js";
import type { AiDraft, Escalation } from "../types.js";
import { SectionTitle } from "./SectionTitle.js";

export function ApprovalEscalationPanel() {
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<AiDraft[]>([]);
  const [escalations, setEscalations] = useState<Escalation[]>([]);
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  async function load() {
    const [draftResult, escalationResult] = await Promise.all([
      api<{ items: AiDraft[] }>("/api/ai-drafts"),
      api<{ items: Escalation[] }>("/api/escalations"),
    ]);
    setDrafts(draftResult.items);
    setEscalations(escalationResult.items);
  }

  useEffect(() => {
    void load().catch((caught) => setError(caught instanceof Error ? caught.message : String(caught)));
  }, []);

  async function resolveDraft(id: string, action: "approve" | "reject") {
    await api(`/api/ai-drafts/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ action, body: edited[id] }),
    });
    await load();
  }

  async function resolveEscalation(id: string, status: "handled" | "ignored") {
    await api(`/api/escalations/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ status }),
    });
    await load();
  }

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
        <SectionTitle eyebrow={t("humanReview")} title={t("pendingDrafts")} action={<span className="badge badge-accent badge-soft">{drafts.length}</span>} />
        {error && <div role="alert" className="alert alert-error mt-4 text-xs">{error}</div>}
        <div className="mt-6 flex flex-col gap-3">
          {drafts.map((draft) => (
            <div className="rounded-box border border-base-300 p-4" key={draft.id}>
              <div className="flex items-center justify-between gap-3">
                <strong className="text-sm">{draft.displayName ?? draft.jid}</strong>
                <span className="font-mono text-[9px] text-base-content/35">{draft.latencyMs} ms</span>
              </div>
              <textarea
                className="textarea textarea-bordered mt-3 w-full text-xs leading-5"
                value={edited[draft.id] ?? draft.body}
                onChange={(event) => setEdited((items) => ({ ...items, [draft.id]: event.target.value }))}
              />
              <div className="mt-3 flex justify-end gap-2">
                <button className="btn btn-ghost btn-sm" onClick={() => void resolveDraft(draft.id, "reject")} type="button">{t("reject")}</button>
                <button className="btn btn-accent btn-sm" onClick={() => void resolveDraft(draft.id, "approve")} type="button">{t("approveAndSend")}</button>
              </div>
            </div>
          ))}
          {drafts.length === 0 && <p className="py-8 text-center text-xs text-base-content/40">{t("noPendingDrafts")}</p>}
        </div>
      </article>
      <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
        <SectionTitle eyebrow={t("requiresAttention")} title={t("escalationInbox")} action={<span className="badge badge-warning badge-soft">{escalations.filter((item) => item.status === "open").length}</span>} />
        <div className="mt-6 flex max-h-[520px] flex-col gap-2 overflow-auto">
          {escalations.map((item) => (
            <div className={`rounded-box border p-3 ${item.status === "open" ? "border-warning/30 bg-warning/5" : "border-base-300 opacity-55"}`} key={item.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <strong className="block text-xs">{item.title}</strong>
                  <span className="mt-1 block text-[9px] text-base-content/40">{item.displayName ?? item.jid ?? t("system")}</span>
                </div>
                <span className="badge badge-ghost badge-xs">{item.type}</span>
              </div>
              <p className="mt-2 text-[10px] leading-4 text-base-content/55">{item.detail}</p>
              {item.status === "open" && (
                <div className="mt-3 flex justify-end gap-2">
                  <button className="btn btn-ghost btn-xs" onClick={() => void resolveEscalation(item.id, "ignored")} type="button">{t("ignore")}</button>
                  <button className="btn btn-accent btn-soft btn-xs" onClick={() => void resolveEscalation(item.id, "handled")} type="button">{t("handled")}</button>
                </div>
              )}
            </div>
          ))}
          {escalations.length === 0 && <p className="py-8 text-center text-xs text-base-content/40">{t("noEscalations")}</p>}
        </div>
      </article>
    </div>
  );
}
