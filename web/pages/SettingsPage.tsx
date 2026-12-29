import { useEffect, useState } from "react";
import { api, put } from "../api.js";
import { Icon } from "../components/Icon.js";
import { SectionTitle } from "../components/SectionTitle.js";
import { WebhookLogPanel } from "../components/WebhookLogPanel.js";
import { useI18n } from "../lib/i18n.js";
import { AccountSettings } from "../components/AccountSettings.js";
import { activityToLog } from "../lib/activity.js";
import { KnowledgeBasePanel } from "../components/KnowledgeBasePanel.js";
import { PlaygroundPanel } from "../components/PlaygroundPanel.js";
import { AutomationPanel } from "../components/AutomationPanel.js";

type SettingsTab =
  | "account"
  | "ai"
  | "knowledge"
  | "playground"
  | "rules"
  | "automation"
  | "privacy"
  | "activity";

const personaTemplate = `Kamu adalah asisten WhatsApp milik [NAMA KAMU].

Peran:
- Bantu membalas percakapan sehari-hari saat pemilik sedang tidak aktif.
- Jaga nada tetap [SANTAI / PROFESIONAL / RAMAH].

Gaya bahasa:
- Gunakan bahasa Indonesia yang singkat dan natural.
- Hindari basa-basi panjang, jargon, emoji berlebihan, dan gaya formal yang kaku.
- Panggil lawan bicara berdasarkan konteks, jangan selalu menyebut nama.

Batasan:
- Jangan mengaku sebagai manusia.
- Jangan mengarang harga, jadwal, janji, atau informasi sensitif.
- Jika informasi tidak cukup, katakan dengan jujur dan beri tahu pemilik akan menindaklanjuti.

Informasi yang boleh dipakai:
- [JAM AKTIF / LAYANAN / PRODUK / KONTAK PENTING]

Jika pesan membutuhkan keputusan pemilik, minta nomor kontak atau balas bahwa pesan sudah diteruskan.`;
import type { Snapshot, TenantSettings } from "../types.js";

export function SettingsPage({
  settings,
  activity = [],
  run,
  user,
  onUserUpdated,
}: {
  settings: TenantSettings;
  activity?: Snapshot["activity"];
  run: (action: () => Promise<Snapshot>, message?: string) => Promise<boolean>;
  user: import("../types.js").User;
  onUserUpdated: (user: import("../types.js").User) => void;
}) {
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(settings.geminiModel);
  const [prompt, setPrompt] = useState(settings.systemPrompt);
  const [autoPause, setAutoPause] = useState(settings.autoPauseOnHumanReply);
  const [allowGroups, setAllowGroups] = useState(settings.allowGroups);
  const [debounce, setDebounce] = useState(settings.messageDebounceMs);
  const [retentionDays, setRetentionDays] = useState(
    settings.messageRetentionDays,
  );
  const [allowedJids, setAllowedJids] = useState(settings.allowedJids.join(", "));
  const [busy, setBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState("");
  const [testError, setTestError] = useState("");
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTab>("ai");
  const { t } = useI18n();

  useEffect(() => {
    setModel(settings.geminiModel);
    setPrompt(settings.systemPrompt);
    setAutoPause(settings.autoPauseOnHumanReply);
    setAllowGroups(settings.allowGroups);
    setDebounce(settings.messageDebounceMs);
    setRetentionDays(settings.messageRetentionDays);
    setAllowedJids(settings.allowedJids.join(", "));
  }, [settings]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const saved = await run(
        () =>
          put("/api/settings", {
            ...(apiKey ? { geminiApiKey: apiKey } : {}),
            geminiModel: model,
            systemPrompt: prompt,
            autoPauseOnHumanReply: autoPause,
            allowGroups,
            messageDebounceMs: debounce,
            messageRetentionDays: retentionDays,
            allowedJids: allowedJids
              .split(",")
              .map((jid) => jid.trim())
              .filter(Boolean),
          }),
        t("settingsSaved"),
      );
      if (saved) setApiKey("");
    } finally {
      setBusy(false);
    }
  }

  async function testGemini() {
    setTestBusy(true);
    setTestResult("");
    setTestError("");
    try {
      const result = await api<{
        ok: boolean;
        latencyMs: number;
        savedConfiguration: boolean;
      }>(
        "/api/settings/gemini-test",
        {
          method: "POST",
          body: JSON.stringify({
            ...(apiKey ? { geminiApiKey: apiKey } : {}),
            geminiModel: model,
            systemPrompt: prompt,
          }),
        },
      );
      setTestResult(
        `${t("geminiTestPassed")} ${result.latencyMs} ms${
          result.savedConfiguration ? "" : `. ${t("saveBeforeChecklist")}`
        }`,
      );
    } catch (error) {
      setTestError(error instanceof Error ? error.message : String(error));
    } finally {
      setTestBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-5 xl:flex-row xl:items-end xl:gap-12">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">{t("settingsEyebrow")}</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">{t("settingsTitle")}</h2>
        </div>
        <p className="max-w-sm text-xs leading-6 text-base-content/55">
          {t("settingsDesc")}
        </p>
      </div>

      <div className="tabs tabs-boxed w-full gap-1 overflow-x-auto bg-base-100 p-1.5" role="tablist">
        {([
          ["account", t("settingsAccount"), "users"],
          ["ai", t("settingsAi"), "spark"],
          ["knowledge", t("knowledge"), "chat"],
          ["playground", t("playground"), "spark"],
          ["rules", t("settingsRules"), "settings"],
          ["automation", t("automation"), "connection"],
          ["privacy", t("settingsPrivacy"), "check"],
          ["activity", t("workspaceActivity"), "activity"],
        ] as const).map(([id, label, icon]) => (
          <button
            className={`tab shrink-0 gap-2 px-4 ${activeTab === id ? "tab-active" : ""}`}
            onClick={() => setActiveTab(id)}
            role="tab"
            aria-selected={activeTab === id}
            type="button"
            key={id}
          >
            <Icon name={icon} className="size-4" />
            {label}
          </button>
        ))}
      </div>

      {activeTab === "account" ? (
        <AccountSettings user={user} onUserUpdated={onUserUpdated} />
      ) : activeTab === "knowledge" ? (
        <KnowledgeBasePanel />
      ) : activeTab === "playground" ? (
        <PlaygroundPanel settings={settings} />
      ) : activeTab === "automation" ? (
        <AutomationPanel settings={settings} run={run} />
      ) : (
      <form className={`grid items-start gap-4 ${activeTab === "activity" ? "" : "xl:grid-cols-[minmax(0,1fr)_330px]"}`} onSubmit={save}>
        <div className="flex flex-col gap-4">
          {activeTab === "ai" && (
          <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
        <SectionTitle
          eyebrow="Model & persona"
          title={t("aiConfig")}
          action={
            <span className={`badge gap-2 border text-[10px] font-semibold ${settings.geminiKeyConfigured ? "badge-success badge-soft" : "badge-ghost border-base-300"}`}>
              <i className={`status size-2 ${settings.geminiKeyConfigured ? "status-success" : "status-neutral"}`} />
              {settings.geminiKeyConfigured ? t("keySaved") : t("keyMissing")}
            </span>
          }
        />

        <div className="mt-7 grid gap-5 md:grid-cols-2">
          <div className="form-control gap-1.5">
            <div className="flex w-full items-center justify-between gap-3">
              <label className="label-text font-semibold" htmlFor="gemini-api-key">Gemini API key</label>
              <a
                className="ml-auto shrink-0 text-[10px] font-semibold text-accent hover:underline"
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noreferrer"
              >
                {t("createApiKey")} ↗
              </a>
            </div>
            <div className="input input-bordered flex w-full items-center gap-2">
              <Icon name="key" className="size-4 text-base-content/40" />
              <input id="gemini-api-key" className="min-w-0 flex-1 bg-transparent font-mono text-xs outline-none" value={apiKey} onChange={(event) => setApiKey(event.target.value)} type="password" placeholder={settings.geminiKeyConfigured ? "Key sudah tersimpan" : "AIza..."} autoComplete="off" />
            </div>
            <small className="text-[9px] leading-4 text-base-content/40">{t("leaveBlank")}</small>
          </div>
          <label className="form-control gap-1.5">
            <span className="label-text font-semibold">{t("model")}</span>
            <input className="input input-bordered w-full" value={model} onChange={(event) => setModel(event.target.value)} />
            <small className="text-[9px] leading-4 text-base-content/40">
              {t("modelHelp")}
            </small>
          </label>
          {(testResult || testError) && (
            <div className={`alert md:col-span-2 ${testError ? "alert-error" : "alert-success"}`}>
              <Icon name={testError ? "connection" : "check"} className="size-4" />
              <span className="text-xs">{testError || testResult}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 md:col-span-2">
            <button
              className="btn btn-outline btn-sm"
              disabled={testBusy || (!apiKey && !settings.geminiKeyConfigured)}
              onClick={() => void testGemini()}
              type="button"
            >
              {testBusy ? <span className="loading loading-spinner loading-xs" /> : <Icon name="connection" className="size-4" />}
              {testBusy ? t("testingConnection") : t("testConnection")}
            </button>
            {settings.geminiLastTestedAt && (
              <span className="text-[9px] text-base-content/40">
                {t("lastTested")} {new Date(settings.geminiLastTestedAt).toLocaleString()}
              </span>
            )}
          </div>
          <div className="alert bg-accent/5 text-base-content md:col-span-2">
            <Icon name="key" className="size-4 shrink-0 text-accent" />
            <div className="text-[11px] leading-5">
              <strong className="block text-xs">{t("getApiKey")}</strong>
              <ol className="ml-4 mt-1 list-decimal text-base-content/55">
                <li>Buka Google AI Studio dan login dengan akun Google.</li>
                <li>Pilih <strong>Create API key</strong> lalu pilih atau buat Google Cloud project.</li>
                <li>Salin key yang dimulai dengan <code className="font-mono text-accent">AIza</code>.</li>
                <li>Tempel di kolom ini lalu simpan. Jangan publikasikan key atau kirim ke orang lain.</li>
              </ol>
            </div>
          </div>
          <label className="form-control gap-1.5 md:col-span-2">
            <span className="label-text flex items-center justify-between font-semibold">
              {t("persona")}
              <button
                className="btn btn-ghost btn-xs text-accent"
                type="button"
                onClick={() => setPrompt(personaTemplate)}
              >
                {t("useTemplate")}
              </button>
            </span>
            <textarea className="textarea textarea-bordered min-h-40 w-full leading-6" rows={7} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder={t("personaPlaceholder")} />
            <div className="rounded-box border border-base-300 bg-base-200/40 p-3 text-[10px] leading-5 text-base-content/45">
              <strong className="block text-[11px] text-base-content/70">Susun persona dengan 4 bagian</strong>
              <span className="mt-1 block"><b className="text-accent">Peran</b> — siapa asisten ini dan tugas utamanya.</span>
              <span className="block"><b className="text-accent">Gaya bahasa</b> — santai/formal, singkat, bahasa, emoji, cara menyapa.</span>
              <span className="block"><b className="text-accent">Batasan</b> — hal yang tidak boleh diklaim, dijanjikan, atau dibagikan.</span>
              <span className="block"><b className="text-accent">Konteks bisnis</b> — jam aktif, layanan, harga, jadwal, dan info penting.</span>
            </div>
          </label>
        </div>
          </article>
          )}

          {activeTab === "rules" && (
          <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
            <SectionTitle eyebrow="Limits" title={t("rules")} />
            <div className="mt-7 grid gap-5 md:grid-cols-2">
              <label className="form-control gap-1.5">
                <span className="label-text font-semibold">Debounce pesan</span>
                <div className="input input-bordered flex items-center gap-2">
                  <input className="min-w-0 flex-1 bg-transparent outline-none" type="number" min={0} max={30000} value={debounce} onChange={(event) => setDebounce(Number(event.target.value))} />
                  <span className="text-xs text-base-content/40">ms</span>
                </div>
                <small className="text-[9px] leading-4 text-base-content/40">Waktu tunggu sebelum AI menyusun balasan.</small>
              </label>
              <label className="form-control gap-1.5">
                <span className="label-text font-semibold">Nomor yang diizinkan</span>
                <input className="input input-bordered w-full" value={allowedJids} onChange={(event) => setAllowedJids(event.target.value)} placeholder="62812@s.whatsapp.net" />
                <small className="text-[9px] leading-4 text-base-content/40">Kosongkan untuk mengizinkan semua chat pribadi.</small>
              </label>
            </div>
          </article>
          )}

          {activeTab === "privacy" && (
          <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
            <SectionTitle eyebrow={t("privacyEyebrow")} title={t("dataPrivacy")} />
            <div className="mt-7 grid gap-5 md:grid-cols-2">
              <label className="form-control gap-1.5">
                <span className="label-text font-semibold">{t("messageRetention")}</span>
                <select
                  className="select select-bordered w-full"
                  value={retentionDays}
                  onChange={(event) =>
                    setRetentionDays(
                      Number(event.target.value) as 7 | 30 | 90 | 365,
                    )
                  }
                >
                  <option value={7}>{t("retention7")}</option>
                  <option value={30}>{t("retention30")}</option>
                  <option value={90}>{t("retention90")}</option>
                  <option value={365}>{t("retention365")}</option>
                </select>
                <small className="text-[9px] leading-4 text-base-content/40">
                  {t("retentionHelp")}
                </small>
              </label>
              <div className="alert bg-warning/10 text-base-content">
                <Icon name="check" className="size-4 shrink-0 text-warning" />
                <div className="text-[10px] leading-5">
                  <strong className="block text-xs">{t("privacyNotice")}</strong>
                  <p className="mt-1 text-base-content/55">{t("privacyNoticeDetail")}</p>
                </div>
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-3 border-t border-base-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[10px] leading-5 text-base-content/45">
                {t("clearHistoryHelp")}
              </p>
              <button
                className="btn btn-outline btn-error btn-sm shrink-0"
                type="button"
                disabled={busy || privacyBusy}
                onClick={async () => {
                  if (!confirm(t("clearHistoryConfirm"))) return;
                  setPrivacyBusy(true);
                  try {
                    await run(
                      () =>
                        api<Snapshot>("/api/privacy/message-history", {
                          method: "DELETE",
                        }),
                      t("historyCleared"),
                    );
                  } finally {
                    setPrivacyBusy(false);
                  }
                }}
              >
                {privacyBusy ? t("deleting") : t("clearHistory")}
              </button>
            </div>
          </article>
          )}
        </div>

        {activeTab !== "activity" && (
        <aside className="xl:sticky xl:top-24">
          {activeTab === "rules" && (
          <article className="card card-border bg-base-100 p-5 pb-3 shadow-xs sm:p-6 sm:pb-3">
            <SectionTitle eyebrow={t("behavior")} title={t("autoControls")} />
            <label className="label mt-5 cursor-pointer items-start justify-between gap-4 border-t border-base-200 px-0 py-5">
              <span className="label-text max-w-60"><strong className="block text-xs">{t("pauseOnReply")}</strong><small className="mt-1 block text-[9px] leading-4 text-base-content/45">{t("pauseOnReplyHelp")}</small></span>
              <input className="toggle toggle-accent" type="checkbox" checked={autoPause} onChange={(event) => setAutoPause(event.target.checked)} />
            </label>
            <label className="label cursor-pointer items-start justify-between gap-4 border-t border-base-200 px-0 py-5">
              <span className="label-text max-w-60"><strong className="block text-xs">{t("allowGroupReplies")}</strong><small className="mt-1 block text-[9px] leading-4 text-base-content/45">{t("allowGroupRepliesHelp")}</small></span>
              <input className="toggle toggle-accent" type="checkbox" checked={allowGroups} onChange={(event) => setAllowGroups(event.target.checked)} />
            </label>
          </article>
          )}

          <div className={`${activeTab === "rules" ? "mt-4" : ""} flex flex-col-reverse gap-3 rounded-box border border-base-300 bg-base-100 p-3 sm:flex-row sm:items-center sm:justify-between`}>
            {activeTab === "ai" && settings.geminiKeyConfigured && (
              <button
                className="btn btn-ghost btn-sm text-error"
                type="button"
                onClick={() => {
                  if (confirm("Hapus Gemini API key dari akun ini?")) {
                    void run(
                      () => api<Snapshot>("/api/settings/api-key", { method: "DELETE" }),
                      t("apiKeyDeleted"),
                    );
                  }
                }}
              >
                {t("deleteApiKey")}
              </button>
            )}
            <button className="btn btn-accent sm:ml-auto" disabled={busy || privacyBusy}>
              <span>{busy ? t("saving") : t("saveChanges")}</span>
              {!busy && <Icon name="check" className="size-4" />}
            </button>
          </div>
        </aside>
        )}

        {activeTab === "activity" && (
          <div>
            <WebhookLogPanel
              logs={activity.map(activityToLog)}
              title={t("workspaceActivity")}
            />
          </div>
        )}
      </form>
      )}
    </section>
  );
}
