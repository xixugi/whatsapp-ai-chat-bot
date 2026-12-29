import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bot,
  Gauge,
  LogOut,
  MessageCircleMore,
  Pause,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { api } from "../api.js";
import { messageOf } from "../lib/format.js";
import type { AdminDashboard, AdminUser } from "../types.js";
import { useI18n } from "../lib/i18n.js";
import { Avatar } from "../components/Avatar.js";

type UserAction = "suspend" | "activate" | "pause-ai" | "revoke-sessions";

function formatDuration(seconds: number) {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  return days ? `${days}h ${hours}j` : `${hours}j ${minutes}m`;
}

function formatTime(value: string | null) {
  if (!value) return "Belum ada aktivitas";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function humanAction(action: string) {
  return action
    .replaceAll("_", " ")
    .replace(/^user/, "user ")
    .replace(/^google/, "google ");
}

export function AdminPage({ currentUserId }: { currentUserId: string }) {
  const { t, language } = useI18n();
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "suspended">("all");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [auditPage, setAuditPage] = useState(1);
  const auditPageSize = 8;

  const load = useCallback(async () => {
    try {
      setData(await api<AdminDashboard>("/api/admin/overview"));
      setError("");
    } catch (caught) {
      setError(messageOf(caught));
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    const pageTotal = Math.max(
      1,
      Math.ceil((data?.activity.length ?? 0) / auditPageSize),
    );
    setAuditPage((current) => Math.min(current, pageTotal));
  }, [data?.activity.length]);

  async function runAction(user: AdminUser, action: UserAction) {
    if (
      action === "suspend" &&
      !confirm(`Nonaktifkan akun ${user.displayName}? Seluruh sesi akan dicabut.`)
    ) {
      return;
    }

    setBusyId(user.id);
    setError("");
    try {
      await api(`/api/admin/users/${user.id}/action`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      await load();
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusyId("");
    }
  }

  async function deleteUser(user: AdminUser) {
    if (user.id === currentUserId) return;
    const confirmed = confirm(
      `HAPUS PERMANEN akun ${user.displayName} (${user.email})?\n\nSemua percakapan, pesan, sesi, pengaturan, API key, dan data WhatsApp pengguna akan dihapus. Tindakan ini tidak dapat dibatalkan.`,
    );
    if (!confirmed) return;

    setBusyId(user.id);
    setError("");
    try {
      await api(`/api/admin/users/${user.id}`, { method: "DELETE" });
      await load();
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusyId("");
    }
  }

  const users = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return (
      data?.users.filter((user) => {
        if (filter === "active" && user.isSuspended) return false;
        if (filter === "suspended" && !user.isSuspended) return false;
        return (
          !normalized ||
          user.displayName.toLowerCase().includes(normalized) ||
          user.email.toLowerCase().includes(normalized)
        );
      }) ?? []
    );
  }, [data, filter, query]);

  if (!data) {
    return (
      <div className="flex min-h-96 items-center justify-center">
        {error ? (
          <div role="alert" className="alert alert-error max-w-lg">{error}</div>
        ) : (
          <span className="loading loading-dots text-accent" />
        )}
      </div>
    );
  }

  const overview = data.overview;
  const maxTraffic = Math.max(1, ...data.traffic.map((item) => item.messages));
  const errorRate = overview.requestCount
    ? ((overview.errorCount / overview.requestCount) * 100).toFixed(2)
    : "0.00";
  const auditPageTotal = Math.max(
    1,
    Math.ceil(data.activity.length / auditPageSize),
  );
  const visibleAudit = data.activity.slice(
    (auditPage - 1) * auditPageSize,
    auditPage * auditPageSize,
  );

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-5 xl:flex-row xl:items-end">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">
            {t("adminControl")}
          </p>
          <h2 className="mt-2 text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">
            Super Admin
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="badge badge-success badge-soft gap-2">
            <span className="status status-success size-2" />
            {t("operational")}
          </span>
          <button className="btn btn-ghost btn-sm" onClick={() => void load()}>
            <RefreshCw className="size-4" />
            {t("refresh")}
          </button>
        </div>
      </div>

      {error && <div role="alert" className="alert alert-error">{error}</div>}
      {(overview.aiFailures24h > 0 || overview.errorCount > 0) && (
        <div role="alert" className="alert alert-warning">
          <Activity className="size-4 shrink-0" />
          <span className="text-xs">
            {overview.aiFailures24h} kegagalan AI dan {overview.errorCount} error server terdeteksi. Periksa audit trail dan request ID log.
          </span>
        </div>
      )}

      <div className="stats stats-vertical w-full border border-base-300 bg-base-100 shadow-xs md:stats-horizontal">
        <Metric icon={Users} label={t("totalUsers")} value={overview.users} note={`${overview.suspendedUsers} suspended`} />
        <Metric icon={Smartphone} label="WhatsApp aktif" value={overview.connectedWhatsApp} note={`${overview.activeWorkers} worker aktif`} />
        <Metric icon={Bot} label="AI aktif" value={overview.aiEnabledUsers} note={`${overview.aiMessages24h} balasan / 24j`} />
        <Metric icon={MessageCircleMore} label="Pesan / 24 jam" value={overview.messages24h} note={`${overview.messages7d} dalam 7 hari`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.3fr_.7fr]">
        <article className="card card-border bg-base-100 shadow-xs">
          <div className="card-body p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-accent">Traffic</p>
                <h3 className="mt-1 font-semibold">{t("traffic")}</h3>
              </div>
              <span className="font-mono text-[10px] text-base-content/40">24 jam terakhir</span>
            </div>
            <div className="mt-5 flex h-40 items-end gap-1.5">
              {data.traffic.map((item) => (
                <div
                  className="tooltip flex h-full min-w-1 flex-1 cursor-default items-end"
                  data-tip={`${new Date(item.hour).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}: ${item.messages} pesan`}
                  key={item.hour}
                >
                  <div
                    className="w-full rounded-t-sm bg-accent/65"
                    style={{ height: `${Math.max(4, (item.messages / maxTraffic) * 100)}%` }}
                  />
                </div>
              ))}
              {data.traffic.length === 0 && (
                <div className="grid h-full w-full place-items-center text-xs text-base-content/35">
                  Belum ada traffic pesan.
                </div>
              )}
            </div>
          </div>
        </article>

        <article className="card card-border bg-base-100 shadow-xs">
          <div className="card-body p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-box bg-accent/10 text-accent">
                <Server className="size-4" />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-accent">Runtime</p>
                <h3 className="mt-1 font-semibold">{t("serverStatus")}</h3>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <RuntimeMetric label="Database" value={overview.database} />
              <RuntimeMetric label="Uptime" value={formatDuration(overview.uptimeSeconds)} />
              <RuntimeMetric label="Memory RSS" value={`${overview.memoryMb} MB`} mono />
              <RuntimeMetric label="Request" value={overview.requestCount.toLocaleString("id-ID")} mono />
              <RuntimeMetric label="Error server" value={`${overview.errorCount}`} mono />
              <RuntimeMetric label="Error rate" value={`${errorRate}%`} mono />
              <RuntimeMetric label="AI latency" value={`${overview.aiLatency24h} ms`} mono />
              <RuntimeMetric label="AI gagal / 24j" value={`${overview.aiFailures24h}`} mono />
            </div>
          </div>
        </article>
      </div>

      <article className="card card-border bg-base-100 shadow-xs">
        <div className="card-body gap-5 p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-accent">Pengguna</p>
              <h3 className="mt-1 text-lg font-semibold">{t("userManagement")}</h3>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="input input-bordered input-sm flex items-center gap-2">
                <Search className="size-3.5 text-base-content/35" />
                <input
                  className="w-full bg-transparent outline-none"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("searchUsers")}
                />
              </label>
              <select className="select select-bordered select-sm" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
                <option value="all">{t("allAccounts")}</option>
                <option value="active">{t("activeAccounts")}</option>
                <option value="suspended">{t("suspendedAccounts")}</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="table table-sm">
              <thead>
                <tr className="text-[9px] uppercase tracking-widest text-base-content/35">
                  <th>Pengguna</th>
                  <th>Status</th>
                  <th>Penggunaan</th>
                  <th>Aktivitas terakhir</th>
                  <th className="text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={user.displayName} avatar={user.avatar} className="w-9" />
                        <div>
                          <div className="font-semibold">{user.displayName}</div>
                          <div className="max-w-52 truncate font-mono text-[9px] text-base-content/40">{user.email}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-col gap-1.5">
                        <span className={`badge badge-sm ${user.isSuspended ? "badge-error badge-soft" : "badge-success badge-soft"}`}>
                          {user.isSuspended ? "Ditangguhkan" : "Aktif"}
                        </span>
                        <span className="text-[9px] text-base-content/40">{user.whatsappStatus === "connected" ? "WA online" : "WA offline"}</span>
                      </div>
                    </td>
                    <td className="font-mono text-[10px]">
                      <span>{user.conversations} chat</span>
                      <span className="block text-base-content/35">{user.messages24h} pesan/24j</span>
                    </td>
                    <td className="text-[10px] text-base-content/45">{formatTime(user.lastActivityAt)}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <div className="tooltip" data-tip="Pause AI">
                          <button className="btn btn-ghost btn-square btn-xs" disabled={busyId === user.id || !user.aiEnabled} onClick={() => void runAction(user, "pause-ai")} aria-label={`Pause AI ${user.displayName}`}>
                            <Pause className="size-3.5" />
                          </button>
                        </div>
                        <div className="tooltip" data-tip="Cabut semua sesi">
                          <button className="btn btn-ghost btn-square btn-xs" disabled={busyId === user.id} onClick={() => void runAction(user, "revoke-sessions")} aria-label={`Cabut sesi ${user.displayName}`}>
                            <LogOut className="size-3.5" />
                          </button>
                        </div>
                        <button
                          className={`btn btn-xs ${user.isSuspended ? "btn-success btn-soft" : "btn-error btn-soft"}`}
                          disabled={busyId === user.id || (user.id === currentUserId && !user.isSuspended)}
                          onClick={() => void runAction(user, user.isSuspended ? "activate" : "suspend")}
                          title={user.id === currentUserId ? "Akun super admin dilindungi" : undefined}
                        >
                          {user.isSuspended ? <UserCheck className="size-3.5" /> : <UserX className="size-3.5" />}
                          {user.isSuspended ? "Aktifkan" : "Suspend"}
                        </button>
                        <div className="tooltip tooltip-error" data-tip={user.id === currentUserId ? "Akun super admin dilindungi" : "Hapus permanen"}>
                          <button
                            className="btn btn-ghost btn-square btn-xs text-error"
                            disabled={busyId === user.id || user.id === currentUserId}
                            onClick={() => void deleteUser(user)}
                            aria-label={`Hapus akun ${user.displayName}`}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr><td className="py-12 text-center text-xs text-base-content/40" colSpan={5}>Tidak ada pengguna yang cocok.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </article>

      <article className="card card-border bg-base-100 shadow-xs">
        <div className="card-body gap-4 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-box bg-accent/10 text-accent"><Activity className="size-4" /></span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-accent">Audit trail</p>
              <h3 className="mt-1 font-semibold">{t("recentAudit")}</h3>
            </div>
          </div>
          <div className="rounded-box border border-base-300">
            <div className="divide-y divide-base-300">
              {visibleAudit.map((item) => (
                <div className="flex items-start gap-3 p-3" key={item.id}>
                  <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-accent" />
                  <div className="min-w-0 flex-1">
                    <div className="break-words text-xs font-semibold">{humanAction(item.action)}</div>
                    <div className="mt-1 text-[9px] text-base-content/40">
                      {item.displayName ?? item.email ?? "Sistem"}
                    </div>
                    <time className="mt-1 block font-mono text-[9px] text-base-content/35">{formatTime(item.createdAt)}</time>
                  </div>
                </div>
              ))}
              {data.activity.length === 0 && <p className="p-8 text-center text-xs text-base-content/35">Belum ada aktivitas audit.</p>}
            </div>
            {data.activity.length > auditPageSize && (
              <div className="flex items-center justify-between border-t border-base-300 px-3 py-2">
                <span className="font-mono text-[9px] text-base-content/35">
                  {auditPage} / {auditPageTotal}
                </span>
                <div className="join">
                  <button
                    className="btn btn-ghost btn-xs join-item"
                    disabled={auditPage <= 1}
                    onClick={() => setAuditPage((current) => current - 1)}
                    type="button"
                  >
                    {t("previous")}
                  </button>
                  <button
                    className="btn btn-ghost btn-xs join-item"
                    disabled={auditPage >= auditPageTotal}
                    onClick={() => setAuditPage((current) => current + 1)}
                    type="button"
                  >
                    {t("next")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </article>
    </section>
  );
}

function Metric({
  icon: IconComponent,
  label,
  value,
  note,
}: {
  icon: typeof Gauge;
  label: string;
  value: number;
  note: string;
}) {
  return (
    <div className="stat">
      <div className="stat-figure text-accent"><IconComponent className="size-5" /></div>
      <div className="stat-title text-[10px]">{label}</div>
      <div className="stat-value text-3xl">{value.toLocaleString("id-ID")}</div>
      <div className="stat-desc text-[10px]">{note}</div>
    </div>
  );
}

function RuntimeMetric({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-box border border-base-300 bg-base-200/40 p-3">
      <span className="block text-[9px] text-base-content/35">{label}</span>
      <strong className={`mt-1 block truncate text-xs ${mono ? "font-mono" : ""}`}>{value}</strong>
    </div>
  );
}
