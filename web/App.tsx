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

  if (
    dashboard.view === "error" ||
    !dashboard.user ||
    !dashboard.snapshot
  ) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-base-200 p-5">
        <div className="card card-border w-full max-w-md bg-base-100 shadow-sm">
          <div className="card-body items-center text-center">
            <BrandLogo className="size-12" />
            <h1 className="card-title mt-3">{t("dashboardUnavailable")}</h1>
            <p className="text-sm leading-6 text-base-content/60">
              {dashboard.error || t("dashboardUnavailableDetail")}
            </p>
            <div className="card-actions mt-4">
              <button
                className="btn btn-accent"
                onClick={() => void dashboard.retryDashboard()}
              >
                {t("retry")}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const user = dashboard.user;
  const snapshot = dashboard.snapshot;

  return (
    <DashboardShell
      user={user}
      snapshot={snapshot}
      error={dashboard.error}
      notice={dashboard.notice}
      onLogout={() => void dashboard.logout()}
    >
      {(tab) => {
        if (tab === "admin" && user.isSuperAdmin) {
          return <AdminPage currentUserId={user.id} />;
        }
        if (tab === "conversations") {
          return (
            <ConversationsPage
              snapshot={snapshot}
              busy={dashboard.busy}
              run={dashboard.run}
            />
          );
        }
        if (tab === "settings") {
          return (
            <SettingsPage
              settings={snapshot.settings}
              activity={snapshot.activity}
              run={dashboard.run}
              user={user}
              onUserUpdated={dashboard.updateUser}
            />
          );
        }
        return (
          <OverviewPage
            snapshot={snapshot}
            busy={dashboard.busy}
            run={dashboard.run}
          />
        );
      }}
    </DashboardShell>
  );
}
