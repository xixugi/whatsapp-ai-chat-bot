import { useEffect, useState } from "react";
import { firstName, initials } from "../lib/format.js";
import { readTab, setTab, type DashboardTab } from "../lib/navigation.js";
import type { Snapshot, User } from "../types.js";
import { ConnectionPill } from "./ConnectionPill.js";

const tabs: Array<{ id: DashboardTab; label: string; icon: string }> = [
  { id: "overview", label: "Overview", icon: "⌂" },
  { id: "conversations", label: "Percakapan", icon: "◫" },
  { id: "settings", label: "Pengaturan", icon: "⚙" },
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

  useEffect(() => {
    const change = () => setActiveTab(readTab());
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);

  return (
    <div className="drawer lg:drawer-open min-h-screen bg-base-200">
      <input id="dashboard-drawer" type="checkbox" className="drawer-toggle" />
      <div className="drawer-content flex min-w-0 flex-col">
        <header className="navbar sticky top-0 z-20 border-b border-base-300 bg-base-100/95 px-4 backdrop-blur lg:px-8">
          <div className="flex-none lg:hidden">
            <label htmlFor="dashboard-drawer" aria-label="Buka menu" className="btn btn-square btn-ghost">
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor">
                <path d="M4 6h16M4 12h16M4 18h16" strokeWidth="2" />
              </svg>
            </label>
          </div>
          <div className="flex-1">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-primary">
                Workspace pribadi
              </p>
              <h1 className="text-2xl font-bold">Halo, {firstName(user.displayName)}</h1>
            </div>
          </div>
          <ConnectionPill status={snapshot.runtime.status} />
        </header>

        <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 p-4 pb-24 lg:p-8">
          <div className="pointer-events-none fixed left-1/2 top-20 z-50 w-[min(90vw,520px)] -translate-x-1/2">
            {error && (
              <div role="alert" className="alert alert-error pointer-events-auto shadow-lg">
                <span>{error}</span>
              </div>
            )}
            {!error && notice && (
              <div role="status" className="alert alert-success pointer-events-auto shadow-lg">
                <span>{notice}</span>
              </div>
            )}
          </div>

          <div key={tab} className="transition-opacity duration-300">
            {children(tab)}
          </div>
        </main>

        <nav className="dock z-20 border-t border-base-300 bg-base-100 lg:hidden">
          {tabs.map((item) => (
            <button
              className={tab === item.id ? "dock-active" : ""}
              onClick={() => setTab(item.id)}
              key={item.id}
            >
              <span className="text-lg">{item.icon}</span>
              <span className="dock-label">{item.label}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className="drawer-side z-30">
        <label htmlFor="dashboard-drawer" aria-label="Tutup menu" className="drawer-overlay" />
        <aside className="menu flex min-h-full w-64 flex-nowrap bg-neutral p-5 text-neutral-content">
          <a className="mb-8 flex items-center gap-3 px-2 text-lg font-bold" href="/dashboard">
            <span className="btn btn-primary btn-square btn-sm pointer-events-none">W</span>
            WA AI Bot
          </a>
          <nav className="flex flex-1 flex-col gap-2">
            {tabs.map((item) => (
              <button
                className={`btn justify-start border-0 ${
                  tab === item.id ? "btn-active btn-primary" : "btn-ghost"
                }`}
                onClick={() => setTab(item.id)}
                key={item.id}
              >
                <span className="text-lg">{item.icon}</span>
                {item.label}
              </button>
            ))}
          </nav>
          <div className="rounded-box bg-base-100/10 p-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="avatar placeholder">
                <div className="w-10 rounded-lg bg-primary text-primary-content">
                  <span>{initials(user.displayName)}</span>
                </div>
              </div>
              <div className="min-w-0">
                <p className="truncate font-semibold">{user.displayName}</p>
                <p className="truncate text-xs opacity-60">{user.email}</p>
              </div>
            </div>
            <button className="btn btn-ghost btn-sm mt-3 w-full" onClick={onLogout}>
              Keluar
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
