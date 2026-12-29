import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useI18n } from "../lib/i18n.js";
import type { Snapshot, TenantSettings } from "../types.js";
import { SectionTitle } from "./SectionTitle.js";

const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function AutomationPanel({
  settings,
  run,
}: {
  settings: TenantSettings;
  run: (action: () => Promise<Snapshot>, message?: string) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const [timezone, setTimezone] = useState(settings.timezone);
  const [enabled, setEnabled] = useState(settings.scheduleEnabled);
  const [schedule, setSchedule] = useState(settings.schedule);
  const [safeMode, setSafeMode] = useState(settings.safeModeEnabled);
  const [requests, setRequests] = useState(settings.dailyAiRequestsLimit);
  const [tokens, setTokens] = useState(settings.dailyAiTokensLimit);
  const [awayContext, setAwayContext] = useState(settings.awayContext);
  const [defaultReplyMode, setDefaultReplyMode] = useState(settings.defaultReplyMode);

  useEffect(() => {
    setTimezone(settings.timezone);
    setEnabled(settings.scheduleEnabled);
    setSchedule(settings.schedule);
    setSafeMode(settings.safeModeEnabled);
    setRequests(settings.dailyAiRequestsLimit);
    setTokens(settings.dailyAiTokensLimit);
    setAwayContext(settings.awayContext);
    setDefaultReplyMode(settings.defaultReplyMode);
  }, [settings]);

  function save() {
    return run(
      () => api<Snapshot>("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          timezone,
          scheduleEnabled: enabled,
          schedule,
          safeModeEnabled: safeMode,
          dailyAiRequestsLimit: requests,
          dailyAiTokensLimit: tokens,
          awayContext,
          defaultReplyMode,
        }),
      }),
      t("settingsSaved"),
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
        <SectionTitle eyebrow={t("awayContextEyebrow")} title={t("awayContext")} />
        <label className="form-control mt-6 gap-1.5">
          <span className="label-text font-semibold">{t("awayContext")}</span>
          <textarea
            className="textarea textarea-bordered min-h-28 leading-6"
            value={awayContext}
            maxLength={2000}
            onChange={(event) => setAwayContext(event.target.value)}
            placeholder={t("awayContextPlaceholder")}
          />
          <small className="text-[9px] leading-4 text-base-content/40">
            {t("awayContextHelp")}
          </small>
        </label>
      </article>
      <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
        <SectionTitle eyebrow={t("replyControls")} title={t("defaultReplyMode")} />
        <select className="select select-bordered mt-6" value={defaultReplyMode} onChange={(event) => setDefaultReplyMode(event.target.value as typeof defaultReplyMode)}>
          <option value="auto">{t("automatic")}</option>
          <option value="manual">{t("manualOnly")}</option>
          <option value="approval">{t("approvalMode")}</option>
        </select>
        <p className="mt-2 text-[9px] leading-4 text-base-content/40">{t("defaultReplyModeHelp")}</p>
      </article>
      <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
        <SectionTitle eyebrow={t("safety")} title={t("safeAiMode")} />
        <label className="label mt-6 cursor-pointer justify-between">
          <span className="label-text max-w-xl text-xs leading-5">
            <strong className="block">{t("safeAiMode")}</strong>
            <span className="text-base-content/45">{t("safeAiModeHelp")}</span>
          </span>
          <input className="toggle toggle-accent" type="checkbox" checked={safeMode} onChange={(event) => setSafeMode(event.target.checked)} />
        </label>
      </article>
      <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
        <SectionTitle eyebrow={t("automation")} title={t("takeoverSchedule")} />
        <div className="alert alert-info mt-5 text-xs">
          <span>{t("scheduleMeaning")}</span>
        </div>
        <div className="mt-6 grid gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="label cursor-pointer rounded-box border border-base-300 p-3">
              <span className="label-text">{t("enableSchedule")}</span>
              <input className="toggle toggle-accent" type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
            </label>
            <label className="form-control gap-1.5">
              <span className="label-text font-semibold">{t("timezone")}</span>
              <input className="input input-bordered" value={timezone} onChange={(event) => setTimezone(event.target.value)} placeholder="Asia/Jakarta" />
            </label>
          </div>
          <div className="grid gap-2">
            {days.map((day, index) => {
              const current = schedule.find((item) => item.day === index);
              return (
                <div className="grid grid-cols-[90px_1fr_auto_1fr] items-center gap-2" key={day}>
                  <label className="label cursor-pointer justify-start gap-2">
                    <input className="checkbox checkbox-sm checkbox-accent" type="checkbox" checked={Boolean(current)} onChange={(event) => {
                      setSchedule((items) => event.target.checked
                        ? [...items, { day: index, start: "08:00", end: "17:00" }]
                        : items.filter((item) => item.day !== index));
                    }} />
                    <span className="text-xs">{t(`day${index}` as "day0")}</span>
                  </label>
                  <input className="input input-bordered input-sm" type="time" disabled={!current} value={current?.start ?? "08:00"} onChange={(event) => setSchedule((items) => items.map((item) => item.day === index ? { ...item, start: event.target.value } : item))} />
                  <span className="text-xs text-base-content/40">→</span>
                  <input className="input input-bordered input-sm" type="time" disabled={!current} value={current?.end ?? "17:00"} onChange={(event) => setSchedule((items) => items.map((item) => item.day === index ? { ...item, end: event.target.value } : item))} />
                </div>
              );
            })}
          </div>
        </div>
      </article>
      <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
        <SectionTitle eyebrow={t("limits")} title={t("aiUsageLimits")} />
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <label className="form-control gap-1.5">
            <span className="label-text font-semibold">{t("dailyRequests")}</span>
            <input className="input input-bordered" type="number" min={1} max={100000} value={requests} onChange={(event) => setRequests(Number(event.target.value))} />
          </label>
          <label className="form-control gap-1.5">
            <span className="label-text font-semibold">{t("dailyTokens")}</span>
            <input className="input input-bordered" type="number" min={1000} max={100000000} value={tokens} onChange={(event) => setTokens(Number(event.target.value))} />
          </label>
        </div>
        <button className="btn btn-accent mt-5 self-end" onClick={() => void save()} type="button">{t("saveChanges")}</button>
      </article>
    </div>
  );
}
