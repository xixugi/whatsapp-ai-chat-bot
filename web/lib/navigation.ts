export type DashboardTab = "overview" | "conversations" | "settings";

export function readTab(): DashboardTab {
  const hash = location.hash.replace("#", "");
  return hash === "conversations" || hash === "settings" ? hash : "overview";
}

export function setTab(tab: DashboardTab) {
  history.replaceState(null, "", tab === "overview" ? "/dashboard" : `/dashboard#${tab}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
