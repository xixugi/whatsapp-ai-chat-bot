import { DashboardShell } from "./components/DashboardShell.js";
import { useDashboard } from "./hooks/useDashboard.js";
import { AuthPage } from "./pages/AuthPage.js";
import { ConversationsPage } from "./pages/ConversationsPage.js";
import { OverviewPage } from "./pages/OverviewPage.js";
import { SettingsPage } from "./pages/SettingsPage.js";
import { AdminPage } from "./pages/AdminPage.js";
import { BrandLogo } from "./components/BrandLogo.js";
import { useI18n } from "./lib/i18n.js";

export function App() {
  const dashboard = useDashboard();
  const { t } = useI18n();

  if (dashboard.view === "loading") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-base-200 text-base-content/50">
        <BrandLogo className="size-12" />
        <span className="loading loading-dots loading-sm text-accent" />
        <p className="text-xs">{t("loading")}</p>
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
              user={dashboard.user!}
              onUserUpdated={dashboard.updateUser}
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
