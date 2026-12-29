import { useEffect, useState } from "react";
import { firstName, initials } from "../lib/format.js";
import { readTab, setTab, type DashboardTab } from "../lib/navigation.js";
import type { Snapshot, User } from "../types.js";
import { ConnectionPill } from "./ConnectionPill.js";
import { Icon } from "./Icon.js";
import { LanguageToggle, useI18n } from "../lib/i18n.js";

const tabIds: Array<{ id: DashboardTab; icon: "activity" | "chat" | "settings" | "admin" }> = [
  { id: "overview", icon: "activity" },
  { id: "conversations", icon: "chat" },
  { id: "settings", icon: "settings" },
];

export function DashboardShell({
  user,
  snapshot,
  error,
  notice,
  onLogout,
  children,
}: {
  user: User;
  snapshot: Snapshot;
  error: string;
  notice: string;
  onLogout: () => void;
  children: (tab: DashboardTab) => React.ReactNode;
}) {
  const [tab, setActiveTab] = useState(readTab);
  const { t } = useI18n();
  const labelFor = (id: DashboardTab) =>
    id === "overview" ? t("overview") :
    id === "conversations" ? t("conversations") :
    id === "settings" ? t("settings") : t("admin");
  const tabs = user.isSuperAdmin
    ? [...tabIds, { id: "admin" as const, icon: "admin" as const }]
    : tabIds;

  useEffect(() => {
    if (tab === "admin" && !user.isSuperAdmin) setTab("overview");
  }, [tab, user.isSuperAdmin]);

  useEffect(() => {
    const change = () => setActiveTab(readTab());
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);

  return (
    <div className="drawer min-h-screen bg-base-200 lg:drawer-open">
      <input id="dashboard-drawer" type="checkbox" className="drawer-toggle" />
      <div className="drawer-content flex min-w-0 flex-col">
        <header className="navbar sticky top-0 z-20 h-[76px] gap-4 border-b border-base-300 bg-base-100/95 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="lg:hidden">
            <label htmlFor="dashboard-drawer" aria-label={t("openMenu")} className="btn btn-square btn-ghost btn-sm">
              <Icon name="menu" />
            </label>
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="hidden size-9 place-items-center rounded-lg bg-accent font-black text-accent-content sm:grid lg:hidden">W</span>
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.13em] text-base-content/40 max-sm:hidden">{t("workspace")}</p>
              <h1 className="text-base font-semibold tracking-tight sm:text-lg">{t("hello")}, {firstName(user.displayName)}</h1>
            </div>
          </div>
          <ConnectionPill status={snapshot.runtime.status} />
          <LanguageToggle compact />
        </header>

        <main className="mx-auto w-full max-w-[1320px] px-4 py-6 pb-24 sm:px-6 lg:px-9 lg:py-9">
          <div className="toast toast-top toast-center top-20 z-50 w-[min(500px,calc(100vw-32px))]">
            {error && (
              <div role="alert" className="alert alert-error text-sm shadow-lg">
                {error}
              </div>
            )}
            {!error && notice && (
              <div role="status" className="alert alert-success text-sm shadow-lg">
                <Icon name="check" className="size-4" />
                {notice}
              </div>
            )}
          </div>

          <div key={tab}>
            {children(tab)}
          </div>
        </main>

        <nav className="dock z-20 border-t border-base-300 bg-base-100/95 backdrop-blur-lg lg:hidden">
          {tabs.map((item) => (
            <button
              className={tab === item.id ? "dock-active text-accent" : ""}
              onClick={() => setTab(item.id)}
              key={item.id}
            >
              <Icon name={item.icon} />
              <span className="dock-label">{labelFor(item.id)}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className="drawer-side z-30">
        <label htmlFor="dashboard-drawer" aria-label={t("closeMenu")} className="drawer-overlay" />
        <aside className="flex min-h-full w-[246px] flex-col border-r border-neutral-content/5 bg-neutral p-5 text-neutral-content">
          <div className="flex items-center gap-3 px-2">
            <span className="grid size-10 place-items-center rounded-xl bg-accent font-black text-accent-content">W</span>
            <div>
              <strong className="block text-base">Wabot</strong>
              <span className="block text-[10px] text-neutral-content/40">{t("humanFirst")}</span>
            </div>
          </div>

          <nav className="menu mt-11 flex-1 gap-1 px-0">
            <p className="menu-title text-neutral-content/30">Workspace</p>
            {tabs.map((item) => (
              <button
                className={`btn h-11 justify-start border-0 font-medium ${tab === item.id ? "btn-accent" : "btn-ghost text-neutral-content/60 hover:text-neutral-content"}`}
                onClick={() => setTab(item.id)}
                key={item.id}
              >
                <Icon name={item.icon} />
                <span>{labelFor(item.id)}</span>
                <Icon name="chevron" className={`ml-auto size-4 ${tab === item.id ? "opacity-60" : "opacity-0"}`} />
              </button>
            ))}
          </nav>

          <div className="mt-6 border-t border-neutral-content/10 px-1 pt-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-neutral-content/10 text-[10px] font-bold">{initials(user.displayName)}</span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">{user.displayName}</p>
                <span className="block truncate text-[9px] text-neutral-content/35">{user.email}</span>
              </div>
            </div>
            <button className="btn btn-ghost btn-sm mt-3 w-full justify-start px-0 text-neutral-content/40" onClick={onLogout}>
              <Icon name="logout" className="size-4" />
              {t("logout")}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
