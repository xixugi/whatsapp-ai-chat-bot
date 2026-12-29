import { lazy, Suspense } from "react";
import { useDashboard } from "./hooks/useDashboard.js";
import { BrandLogo } from "./components/BrandLogo.js";
import { useI18n } from "./lib/i18n.js";

const ConversationsPage = lazy(() =>
  import("./pages/ConversationsPage.js").then((module) => ({
    default: module.ConversationsPage,
  })),
);
const OverviewPage = lazy(() =>
  import("./pages/OverviewPage.js").then((module) => ({
    default: module.OverviewPage,
  })),
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage.js").then((module) => ({
    default: module.SettingsPage,
  })),
);
const AdminPage = lazy(() =>
  import("./pages/AdminPage.js").then((module) => ({
    default: module.AdminPage,
  })),
);
const AuthPage = lazy(() =>
  import("./pages/AuthPage.js").then((module) => ({
    default: module.AuthPage,
  })),
);
const DashboardShell = lazy(() =>
  import("./components/DashboardShell.js").then((module) => ({
    default: module.DashboardShell,
  })),
);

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
    return (
      <Suspense fallback={<PageLoading />}>
        <AuthPage onSuccess={dashboard.loadDashboard} />
      </Suspense>
    );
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
    <Suspense fallback={<PageLoading />}>
      <DashboardShell
        user={user}
        snapshot={snapshot}
        error={dashboard.error}
        notice={dashboard.notice}
        onLogout={() => void dashboard.logout()}
      >
        {(tab) => (
          <Suspense fallback={<PageLoading />}>
            {tab === "admin" && user.isSuperAdmin ? (
              <AdminPage currentUserId={user.id} />
            ) : tab === "conversations" ? (
              <ConversationsPage
                snapshot={snapshot}
                busy={dashboard.busy}
                run={dashboard.run}
              />
            ) : tab === "settings" ? (
              <SettingsPage
                settings={snapshot.settings}
                activity={snapshot.activity}
                run={dashboard.run}
                user={user}
                onUserUpdated={dashboard.updateUser}
              />
            ) : (
              <OverviewPage
                snapshot={snapshot}
                busy={dashboard.busy}
                run={dashboard.run}
              />
            )}
          </Suspense>
        )}
      </DashboardShell>
    </Suspense>
  );
}

function PageLoading() {
  return (
    <div className="flex min-h-72 items-center justify-center">
      <span className="loading loading-dots loading-sm text-accent" />
    </div>
  );
}
