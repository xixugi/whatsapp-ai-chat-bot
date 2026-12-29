import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../api.js";
import { messageOf } from "../lib/format.js";
import type { Snapshot, User } from "../types.js";

type View = "loading" | "auth" | "dashboard" | "error";

export function useDashboard() {
  const [view, setView] = useState<View>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [connectionError, setConnectionError] = useState("");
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
    void loadDashboard().catch((caught) => {
      if (caught instanceof ApiError && caught.status === 401) {
        setView("auth");
        return;
      }
      setError(messageOf(caught));
      setView("error");
    });
  }, [loadDashboard]);

  useEffect(() => {
    if (view !== "dashboard") return;
    const events = new EventSource("/api/events");
    events.onmessage = (event) => {
      try {
        setSnapshot(JSON.parse(event.data) as Snapshot);
      } catch {
        setConnectionError("Data live tidak valid. Menunggu pembaruan berikutnya...");
      }
    };
    events.onerror = () =>
      setConnectionError("Koneksi live terputus. Mencoba tersambung kembali...");
    events.onopen = () => setConnectionError("");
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
      return true;
    } catch (caught) {
      setError(messageOf(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function retryDashboard() {
    setView("loading");
    setError("");
    try {
      await loadDashboard();
    } catch (caught) {
      setError(messageOf(caught));
      setView("error");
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
    error: error || connectionError,
    notice,
    busy,
    loadDashboard,
    run,
    retryDashboard,
    logout,
    updateUser,
  };
}
