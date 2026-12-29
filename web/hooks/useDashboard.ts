import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { messageOf } from "../lib/format.js";
import type { Snapshot, User } from "../types.js";

type View = "loading" | "auth" | "dashboard";

export function useDashboard() {
  const [view, setView] = useState<View>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const loadDashboard = useCallback(async () => {
    const [{ user: currentUser }, currentSnapshot] = await Promise.all([
      api<{ user: User }>("/api/auth/me"),
      api<Snapshot>("/api/bootstrap"),
    ]);
    setUser(currentUser);
    setSnapshot(currentSnapshot);
    setView("dashboard");
  }, []);

  useEffect(() => {
    void loadDashboard().catch(() => setView("auth"));
  }, [loadDashboard]);

  useEffect(() => {
    if (view !== "dashboard") return;
    const events = new EventSource("/api/events");
    events.onmessage = (event) => setSnapshot(JSON.parse(event.data) as Snapshot);
    events.onerror = () =>
      setError("Koneksi live terputus. Mencoba tersambung kembali...");
    events.onopen = () => setError("");
    return () => events.close();
  }, [view]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4_000);
    return () => clearTimeout(timer);
  }, [notice]);

  async function run(action: () => Promise<Snapshot>, message?: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setSnapshot(await action());
      if (message) setNotice(message);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    setUser(null);
    setSnapshot(null);
    setView("auth");
  }

  function updateUser(nextUser: User) {
    setUser(nextUser);
  }

  return {
    view,
    user,
    snapshot,
    error,
    notice,
    busy,
    loadDashboard,
    run,
    logout,
    updateUser,
  };
}
