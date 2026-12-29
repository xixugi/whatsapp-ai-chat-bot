import { Braces, CheckCircle2, Clock3, TriangleAlert, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "../lib/i18n.js";

export type WebhookLog = {
  id: string;
  event: string;
  status: "success" | "warning" | "error";
  latencyMs?: number;
  createdAt: string;
  payload?: unknown;
};

export function WebhookLogPanel({
  logs,
  title,
}: {
  logs: WebhookLog[];
  title?: string;
}) {
  const { t, language } = useI18n();
  const pageSize = 5;
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<"all" | WebhookLog["status"]>("all");
  const filteredLogs = filter === "all"
    ? logs
    : logs.filter((log) => log.status === filter);
  const pageTotal = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const visibleLogs = filteredLogs.slice((page - 1) * pageSize, page * pageSize);
  const states = {
    success: { icon: CheckCircle2, badge: "badge-success", label: t("success") },
    warning: { icon: TriangleAlert, badge: "badge-warning", label: t("warning") },
    error: { icon: XCircle, badge: "badge-error", label: t("failed") },
  };

  useEffect(() => {
    setPage((current) => Math.min(current, pageTotal));
  }, [pageTotal]);

  useEffect(() => setPage(1), [filter]);

  return (
    <article className="card card-border bg-base-100 shadow-xs">
      <div className="card-body gap-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-box bg-accent/10 text-accent">
              <Braces aria-hidden="true" className="size-4" />
            </span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-base-content/40">
                Developer
              </p>
              <h3 className="mt-1 font-semibold">{title ?? t("webhookLog")}</h3>
            </div>
          </div>
          <span className="badge badge-ghost border border-base-300 font-mono text-[10px]">
            {filteredLogs.length} {t("events")}
          </span>
        </div>
        {logs.length > 0 && (
          <select
            className="select select-bordered select-xs"
            value={filter}
            onChange={(event) => setFilter(event.target.value as typeof filter)}
          >
            <option value="all">{t("allEvents")}</option>
            <option value="success">{t("success")}</option>
            <option value="warning">{t("warning")}</option>
            <option value="error">{t("failed")}</option>
          </select>
        )}

        {filteredLogs.length === 0 ? (
          <div className="flex min-h-32 items-center justify-center rounded-box border border-dashed border-base-300 bg-base-200/40 px-5 text-center">
            <div>
              <Clock3 aria-hidden="true" className="mx-auto size-5 text-base-content/25" />
              <p className="mt-3 text-xs text-base-content/40">{t("noWebhookEvents")}</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-base-300">
            {visibleLogs.map((log) => {
              const state = states[log.status];
              const StateIcon = state.icon;
              return (
                <div className="py-4 first:pt-0 last:pb-0" key={log.id}>
                  <div className="flex items-start gap-2.5">
                    <StateIcon
                      aria-hidden="true"
                      className={`mt-0.5 size-4 shrink-0 ${
                        log.status === "success"
                          ? "text-success"
                          : log.status === "warning"
                            ? "text-warning"
                            : "text-error"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block break-all font-mono text-[11px] font-semibold">
                        {log.event}
                      </span>
                      <time className="mt-1 block font-mono text-[9px] text-base-content/35">
                        {formatActivityTime(log.createdAt, language)}
                      </time>
                    </div>
                    <span className={`badge badge-soft badge-xs shrink-0 ${state.badge}`}>
                      {state.label}
                    </span>
                    {log.latencyMs !== undefined && (
                      <span className="shrink-0 font-mono text-[10px] text-accent">
                        {log.latencyMs} ms
                      </span>
                    )}
                  </div>
                  {log.payload !== undefined && (
                    <pre className="mockup-code mt-3 max-h-44 overflow-auto font-mono text-[11px]">
                      <code>{JSON.stringify(log.payload, null, 2)}</code>
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {filteredLogs.length > pageSize && (
          <div className="flex items-center justify-between border-t border-base-300 pt-3">
            <span className="font-mono text-[9px] text-base-content/35">
              {page} / {pageTotal}
            </span>
            <div className="join">
              <button
                className="btn btn-ghost btn-xs join-item"
                disabled={page <= 1}
                onClick={() => setPage((current) => current - 1)}
                type="button"
              >
                {t("previous")}
              </button>
              <button
                className="btn btn-ghost btn-xs join-item"
                disabled={page >= pageTotal}
                onClick={() => setPage((current) => current + 1)}
                type="button"
              >
                {t("next")}
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

function formatActivityTime(value: string, language: "id" | "en") {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return value;
  const elapsed = Date.now() - timestamp.getTime();
  if (elapsed >= 0 && elapsed < 60_000) {
    return language === "id" ? "Baru saja" : "Just now";
  }
  if (elapsed >= 0 && elapsed < 3_600_000) {
    const minutes = Math.floor(elapsed / 60_000);
    return language === "id"
      ? `${minutes} menit lalu`
      : `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  }
  return timestamp.toLocaleString();
}
