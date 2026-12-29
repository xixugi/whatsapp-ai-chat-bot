import { useState } from "react";
import { api } from "../api.js";
import { useI18n } from "../lib/i18n.js";
import type { TenantSettings } from "../types.js";
import { SectionTitle } from "./SectionTitle.js";

export function PlaygroundPanel({ settings }: { settings: TenantSettings }) {
  const { t } = useI18n();
  const [message, setMessage] = useState("");
  const [prompt, setPrompt] = useState(settings.systemPrompt);
  const [reply, setReply] = useState("");
  const [usage, setUsage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    setBusy(true);
    setError("");
    setReply("");
    try {
      const result = await api<{
        reply: string;
        latencyMs: number;
        usage: { totalTokens: number };
      }>("/api/playground", {
        method: "POST",
        body: JSON.stringify({
          message,
          geminiModel: settings.geminiModel,
          systemPrompt: prompt,
        }),
      });
      setReply(result.reply);
      setUsage(`${result.latencyMs} ms · ${result.usage.totalTokens} tokens`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
      <SectionTitle eyebrow={t("testPersona")} title={t("personaPlayground")} />
      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <label className="form-control gap-1.5">
          <span className="label-text font-semibold">{t("persona")}</span>
          <textarea className="textarea textarea-bordered min-h-64" value={prompt} onChange={(event) => setPrompt(event.target.value)} />
        </label>
        <div className="flex flex-col gap-3">
          <label className="form-control gap-1.5">
            <span className="label-text font-semibold">{t("testMessage")}</span>
            <textarea className="textarea textarea-bordered min-h-32" value={message} onChange={(event) => setMessage(event.target.value)} placeholder={t("testMessagePlaceholder")} />
          </label>
          <button className="btn btn-accent self-end" disabled={busy || !message.trim()} onClick={() => void run()} type="button">
            {busy ? <span className="loading loading-spinner loading-xs" /> : null}
            {t("runTest")}
          </button>
          {error && <div role="alert" className="alert alert-error text-xs">{error}</div>}
          {reply && (
            <div className="rounded-box border border-accent/20 bg-accent/5 p-4">
              <p className="whitespace-pre-wrap text-sm leading-6">{reply}</p>
              <span className="mt-3 block font-mono text-[9px] text-base-content/40">{usage}</span>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
