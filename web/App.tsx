import { DashboardShell } from "./components/DashboardShell.js";
import { useDashboard } from "./hooks/useDashboard.js";
import { AuthPage } from "./pages/AuthPage.js";
import { ConversationsPage } from "./pages/ConversationsPage.js";
import { OverviewPage } from "./pages/OverviewPage.js";
import { SettingsPage } from "./pages/SettingsPage.js";

export function App() {
  const dashboard = useDashboard();

  if (dashboard.view === "loading") {
    return (
      <div className="hero min-h-screen bg-base-200">
        <span className="loading loading-dots loading-lg text-primary" />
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
