import { DashboardShell } from "./components/DashboardShell.js";
import { useDashboard } from "./hooks/useDashboard.js";
import { AuthPage } from "./pages/AuthPage.js";
import { ConversationsPage } from "./pages/ConversationsPage.js";
import { OverviewPage } from "./pages/OverviewPage.js";
import { SettingsPage } from "./pages/SettingsPage.js";
import { AdminPage } from "./pages/AdminPage.js";

export function App() {
  const dashboard = useDashboard();

  if (dashboard.view === "loading") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-base-200 text-base-content/50">
        <span className="grid size-12 place-items-center rounded-xl bg-accent text-xl font-black text-accent-content">W</span>
        <span className="loading loading-dots loading-sm text-accent" />
        <p className="text-xs">Menyiapkan workspace</p>
      </div>
    );
  }

  if (dashboard.view === "auth") {
    return <AuthPage onSuccess={dashboard.loadDashboard} />;
  }

  if (!dashboard.user || !dashboard.snapshot) return null;

  return (
    <DashboardShell
      user={dashboard.user}
      snapshot={dashboard.snapshot}
      error={dashboard.error}
      notice={dashboard.notice}
      onLogout={() => void dashboard.logout()}
    >
      {(tab) => {
        if (tab === "admin" && dashboard.user?.isSuperAdmin) {
          return <AdminPage currentUserId={dashboard.user!.id} />;
        }
        if (tab === "conversations") {
          return (
            <ConversationsPage
              snapshot={dashboard.snapshot!}
              busy={dashboard.busy}
              run={dashboard.run}
            />
          );
        }
        if (tab === "settings") {
          return (
            <SettingsPage
              settings={dashboard.snapshot!.settings}
              run={dashboard.run}
            />
          );
        }
        return (
          <OverviewPage
            snapshot={dashboard.snapshot!}
            busy={dashboard.busy}
            run={dashboard.run}
          />
        );
      }}
    </DashboardShell>
  );
}
