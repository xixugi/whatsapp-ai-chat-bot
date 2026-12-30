import { post } from "../api.js";
import { Icon } from "../components/Icon.js";
import { WhatsAppCard } from "../components/WhatsAppCard.js";
import type { Snapshot } from "../types.js";
import { useI18n } from "../lib/i18n.js";
import { setTab } from "../lib/navigation.js";
import { ApprovalEscalationPanel } from "../components/ApprovalEscalationPanel.js";

export function OverviewPage({
  snapshot,
  busy,
  run,
}: {
  snapshot: Snapshot;
  busy: boolean;
  run: (action: () => Promise<Snapshot>, message?: string) => Promise<boolean>;
}) {
  const activeChats = snapshot.conversations.filter(
    (conversation) => conversation.mode === "ai",
  ).length;
  const { t } = useI18n();
  const onboarding = [
    {
      label: t("onboardingKey"),
      done: snapshot.settings.geminiKeyConfigured,
      action: () => setTab("settings"),
    },
    {
      label: t("onboardingTest"),
      done: Boolean(snapshot.settings.geminiLastTestedAt),
      action: () => setTab("settings"),
    },
    {
      label: t("onboardingWhatsApp"),
      done: snapshot.runtime.status === "connected",
      action: () =>
        void run(() => post("/api/whatsapp/pair", {}), t("preparingQr")),
    },
    {
      label: t("onboardingPersona"),
      done: snapshot.settings.systemPrompt.trim().length > 0,
      action: () => setTab("settings"),
    },
    {
      label: t("onboardingTakeover"),
      done: snapshot.settings.globalAiEnabled,
      action: () =>
        void run(() => post("/api/takeover", { enabled: true }), t("takeoverStarted")),
    },
  ];
  const completedSteps = onboarding.filter((item) => item.done).length;

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-5 xl:flex-row xl:items-end xl:gap-12">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">{t("overviewEyebrow")}</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">{t("overviewTitle")}</h2>
        </div>
        <p className="max-w-sm text-xs leading-6 text-base-content/55">
          {t("overviewDesc")}
        </p>
      </div>

      {completedSteps < onboarding.length && (
        <article className="card card-border bg-base-100 shadow-xs">
          <div className="card-body gap-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-accent">{t("setup")}</p>
                <h3 className="mt-1 font-semibold">{t("setupChecklist")}</h3>
              </div>
              <span className="badge badge-ghost border border-base-300 font-mono text-[10px]">
                {completedSteps}/{onboarding.length}
              </span>
            </div>
            <progress className="progress progress-accent w-full" value={completedSteps} max={onboarding.length} />
            <div className="grid gap-2 md:grid-cols-5">
              {onboarding.map((item) => (
                <button
                  className={`btn h-auto min-h-14 justify-start gap-2 whitespace-normal px-3 py-2 text-left text-xs ${item.done ? "btn-success btn-soft" : "btn-ghost border border-base-300"}`}
                  disabled={item.done || busy}
                  onClick={item.action}
                  type="button"
                  key={item.label}
                >
                  <Icon name={item.done ? "check" : "arrow"} className="size-4 shrink-0" />
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </article>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <article className="card card-border min-h-28 bg-base-100 shadow-xs">
          <div className="card-body grid grid-cols-[auto_1fr_auto] items-center gap-4 p-5">
            <span className="grid size-10 place-items-center rounded-box bg-accent/10 text-accent"><Icon name="chat" /></span>
            <div><p className="text-[10px] font-semibold text-base-content/45">{t("visibleChats")}</p><strong className="mt-1 block text-3xl font-semibold tracking-tight">{String(snapshot.conversations.length).padStart(2, "0")}</strong></div>
            <span className="self-end text-[9px] text-base-content/40">{t("allChats")}</span>
          </div>
        </article>
        <article className="card card-border min-h-28 bg-base-100 shadow-xs">
          <div className="card-body grid grid-cols-[auto_1fr_auto] items-center gap-4 p-5">
            <span className="grid size-10 place-items-center rounded-box bg-accent/10 text-accent"><Icon name="spark" /></span>
            <div><p className="text-[10px] font-semibold text-base-content/45">{t("guardedByAi")}</p><strong className="mt-1 block text-3xl font-semibold tracking-tight">{String(activeChats).padStart(2, "0")}</strong></div>
            <span className="self-end text-[9px] text-base-content/40">{snapshot.settings.globalAiEnabled ? t("modeActive") : t("modeIdle")}</span>
          </div>
        </article>
        <article className="card card-border min-h-28 bg-base-100 shadow-xs">
          <div className="card-body grid grid-cols-[auto_1fr_auto] items-center gap-4 p-5">
            <span className="grid size-10 place-items-center rounded-box bg-whatsapp/10 text-whatsapp"><Icon name="phone" /></span>
            <div><p className="text-[10px] font-semibold text-base-content/45">{t("deviceStatus")}</p><strong className="mt-1 block text-xl font-semibold">{snapshot.runtime.status === "connected" ? "Online" : "Offline"}</strong></div>
            <span className={`self-end text-[9px] ${snapshot.runtime.status === "connected" ? "text-success" : "text-base-content/40"}`}>
              {snapshot.runtime.status === "connected" ? t("ready") : t("disconnected")}
            </span>
          </div>
        </article>
        <article className="card card-border min-h-28 bg-base-100 shadow-xs md:col-span-3">
          <div className="card-body flex flex-row items-center gap-5 p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-box bg-accent/10 text-accent"><Icon name="activity" /></span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between text-[10px] text-base-content/45">
                <span>{t("dailyAiUsage")}</span>
                <span className="font-mono">{snapshot.usage.requests}/{snapshot.settings.dailyAiRequestsLimit} requests · {snapshot.usage.tokens}/{snapshot.settings.dailyAiTokensLimit} tokens</span>
              </div>
              <progress className="progress progress-accent mt-3 w-full" value={Math.max(snapshot.usage.requests / snapshot.settings.dailyAiRequestsLimit, snapshot.usage.tokens / snapshot.settings.dailyAiTokensLimit)} max={1} />
            </div>
          </div>
        </article>
      </div>

      <div className="grid items-stretch gap-3 xl:grid-cols-[1.45fr_.8fr]">
        <article className="card min-h-[420px] bg-neutral text-neutral-content shadow-xs">
          <div className="card-body justify-between p-6 sm:p-8">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] opacity-65">
              {snapshot.settings.globalAiEnabled ? t("takeoverActive") : t("manualControl")}
            </span>
            <span className="flex items-center gap-2 text-[10px] opacity-55">
              <i className={`status size-2 ${snapshot.settings.globalAiEnabled ? "status-success" : "status-neutral"}`} />
              {snapshot.settings.globalAiEnabled ? t("aiWatching") : t("aiWaiting")}
            </span>
          </div>
          <ApprovalEscalationPanel connectionStatus={snapshot.runtime.status} />
          <div className="my-10">
            <h3 className="max-w-2xl text-4xl font-medium leading-[1.08] tracking-[-0.04em] xl:text-5xl">
              {snapshot.settings.globalAiEnabled
                ? t("aiWatchingTitle")
                : t("manualTitle")}
            </h3>
            <p className="mt-5 max-w-xl text-sm leading-7 opacity-55">
              {snapshot.settings.globalAiEnabled
                ? t("aiWatchingDesc")
                : t("manualDesc")}
            </p>
          </div>
          <div className="flex flex-col justify-between gap-5 border-t border-current/10 pt-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-[10px] opacity-50">
              <Icon name="check" className="size-4 text-success" />
              {t("manualPriority")}
            </div>
            <button
              className={`btn border-0 shadow-none sm:min-w-52 sm:justify-between ${snapshot.settings.globalAiEnabled ? "btn-error" : "btn-success"}`}
              disabled={busy}
              onClick={() =>
                void run(
                  () => post("/api/takeover", { enabled: !snapshot.settings.globalAiEnabled }),
                  snapshot.settings.globalAiEnabled
                    ? t("takeoverPaused")
                    : t("takeoverStarted"),
                )
              }
            >
              <span>
                {snapshot.settings.globalAiEnabled
                  ? t("pauseTakeover")
                  : t("startTakeover")}
              </span>
              <Icon name="arrow" className="size-4" />
            </button>
          </div>
          </div>
        </article>

        <WhatsAppCard
          snapshot={snapshot}
          busy={busy}
          onPair={() => void run(() => post("/api/whatsapp/pair", {}), t("preparingQr"))}
          onDisconnect={() => {
            if (confirm(t("disconnectConfirm"))) {
              void run(() => post("/api/whatsapp/disconnect", {}));
            }
          }}
        />
      </div>
    </section>
  );
}
