import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { api, post, put } from "../api.js";
import { Avatar } from "./Avatar.js";
import { Icon } from "./Icon.js";
import { SectionTitle } from "./SectionTitle.js";
import { avatarPresets, presetAvatarUrl } from "../lib/avatars.js";
import { useI18n } from "../lib/i18n.js";
import type { LoginSession, User } from "../types.js";
import { messageOf } from "../lib/format.js";

export function AccountSettings({
  user,
  onUserUpdated,
}: {
  user: User;
  onUserUpdated: (user: User) => void;
}) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [avatar, setAvatar] = useState(user.avatar);
  const [email, setEmail] = useState(user.email);
  const [emailCode, setEmailCode] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [pendingEmail, setPendingEmail] = useState(user.pendingEmail);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sessions, setSessions] = useState<LoginSession[]>([]);

  useEffect(() => {
    void api<{ items: LoginSession[] }>("/api/account/sessions")
      .then((result) => setSessions(result.items))
      .catch((caught) => setError(messageOf(caught)));
  }, []);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api<{ user: User }>("/api/account/profile", {
        method: "PUT",
        body: JSON.stringify({ displayName, avatar }),
      });
      onUserUpdated(result.user);
      setMessage(t("profileSaved"));
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function uploadAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError(t("avatarFormat"));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError(t("avatarTooLarge"));
      return;
    }
    try {
      const dataUrl = await resizeAvatar(file);
      setAvatar(dataUrl);
      setError("");
    } catch {
      setError(t("avatarProcessFailed"));
    }
  }

  async function requestEmailChange() {
    setEmailBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await post<{ pendingEmail: string }>(
        "/api/account/email-change",
        { email },
      );
      setPendingEmail(result.pendingEmail);
      setMessage(t("emailVerificationSent"));
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setEmailBusy(false);
    }
  }

  async function confirmEmailChange() {
    setEmailBusy(true);
    setError("");
    try {
      await post("/api/account/email-change/confirm", { code: emailCode });
      setMessage(t("emailChanged"));
      window.setTimeout(() => window.location.reload(), 700);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setEmailBusy(false);
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await put("/api/account/password", { currentPassword, newPassword });
      setMessage(t("passwordChangedAccount"));
      window.setTimeout(() => window.location.reload(), 700);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function exportData() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/account/export", {
        credentials: "same-origin",
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(payload.error ?? `HTTP ${response.status}`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `wabot-export-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage(t("dataExported"));
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount() {
    if (!confirm(t("deleteAccountConfirm"))) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/account", {
        method: "DELETE",
        body: JSON.stringify({ confirm: true }),
      });
      window.location.assign("/");
    } catch (caught) {
      setError(messageOf(caught));
      setBusy(false);
    }
  }

  return (
    <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
      <SectionTitle eyebrow={t("profileEyebrow")} title={t("accountProfile")} />

      {(error || message) && (
        <div className={`alert mt-5 text-sm ${error ? "alert-error" : "alert-success"}`}>
          {error || message}
        </div>
      )}

      <form className="mt-7 grid gap-7 lg:grid-cols-[210px_minmax(0,1fr)]" onSubmit={saveProfile}>
        <div>
          <div className="flex justify-center">
            <Avatar name={displayName || user.displayName} avatar={avatar} className="w-28" />
          </div>
          <input
            ref={fileRef}
            className="hidden"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={uploadAvatar}
          />
          <button
            className="btn btn-outline btn-sm mt-4 w-full"
            type="button"
            onClick={() => fileRef.current?.click()}
          >
            <Icon name="phone" className="size-4" />
            {t("uploadAvatar")}
          </button>
          <p className="mt-2 text-center text-[9px] leading-4 text-base-content/40">
            JPG, PNG, WebP · max 5 MB
          </p>
          <div className="mt-5 grid grid-cols-4 gap-2">
            {avatarPresets.map((preset) => (
              <button
                className={`avatar rounded-box p-0.5 ${avatar === preset.id ? "ring-2 ring-accent" : ""}`}
                key={preset.id}
                type="button"
                aria-label={preset.name}
                title={`${preset.name} ${t("freeAvatar")}`}
                onClick={() => setAvatar(preset.id)}
              >
                <div className="w-full rounded-box">
                  <img alt={preset.name} src={presetAvatarUrl(preset.id)} />
                </div>
              </button>
            ))}
          </div>
          <p className="mt-2 text-center text-[9px] text-base-content/35">
            {t("freeAvatarPack")}
          </p>
        </div>

        <div className="grid gap-5">
          <label className="form-control gap-1.5">
            <span className="label-text font-semibold">{t("username")}</span>
            <input
              className="input input-bordered w-full"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
          </label>

          <div className="form-control gap-1.5">
            <label className="label-text font-semibold" htmlFor="account-email">
              {t("email")}
            </label>
            <div className="join">
              <input
                id="account-email"
                className="input input-bordered join-item w-full"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                type="email"
                required
              />
              <button
                className="btn btn-outline join-item"
                type="button"
                disabled={emailBusy || email.toLowerCase() === user.email.toLowerCase()}
                onClick={() => void requestEmailChange()}
              >
                {t("verifyNewEmail")}
              </button>
            </div>
            {pendingEmail && (
              <div className="mt-2 rounded-box border border-warning/30 bg-warning/5 p-3">
                <p className="text-[10px] text-warning">
                  {t("pendingEmail")}: <span className="font-mono">{pendingEmail}</span>
                </p>
                <div className="join mt-3 w-full">
                  <input
                    className="input input-bordered input-sm join-item min-w-0 flex-1 font-mono tracking-[0.3em]"
                    value={emailCode}
                    onChange={(event) => setEmailCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    inputMode="numeric"
                    placeholder="000000"
                  />
                  <button
                    className="btn btn-accent btn-sm join-item"
                    type="button"
                    disabled={emailBusy || emailCode.length !== 6}
                    onClick={() => void confirmEmailChange()}
                  >
                    {t("confirm")}
                  </button>
                </div>
              </div>
            )}
          </div>

          <button className="btn btn-accent justify-self-end" disabled={busy}>
            {busy ? t("saving") : t("saveProfile")}
          </button>
        </div>
      </form>

      {user.providers.password && (
        <form className="mt-8 border-t border-base-300 pt-7" onSubmit={changePassword}>
          <SectionTitle eyebrow={t("security")} title={t("changePassword")} />
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <label className="form-control gap-1.5">
              <span className="label-text font-semibold">{t("currentPassword")}</span>
              <input
                className="input input-bordered w-full"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <label className="form-control gap-1.5">
              <span className="label-text font-semibold">{t("newPassword")}</span>
              <input
                className="input input-bordered w-full"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                type="password"
                autoComplete="new-password"
                minLength={12}
                required
              />
            </label>
          </div>
          <p className="mt-3 text-[10px] text-base-content/40">{t("passwordPolicy")}</p>
          <button className="btn btn-outline mt-5" disabled={busy}>{t("updatePassword")}</button>
        </form>
      )}

      <div className="mt-8 flex flex-col gap-3 border-t border-base-300 pt-7 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold">{t("yourData")}</p>
          <p className="mt-1 text-[10px] leading-4 text-base-content/40">{t("dataControlsHelp")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => void exportData()} type="button">
            {t("exportData")}
          </button>
          <button className="btn btn-error btn-soft btn-sm" disabled={busy || user.isSuperAdmin} onClick={() => void deleteAccount()} type="button">
            {t("deleteAccount")}
          </button>
        </div>
      </div>

      <div className="mt-8 border-t border-base-300 pt-7">
        <SectionTitle eyebrow={t("security")} title={t("loginSessions")} />
        <div className="mt-4 flex flex-col divide-y divide-base-300 rounded-box border border-base-300">
          {sessions.map((session) => (
            <div className="flex flex-wrap items-center gap-3 p-3" key={session.id}>
              <Icon name="connection" className="size-4 shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold">{session.userAgent || t("unknownDevice")}</div>
                <div className="mt-1 text-[9px] text-base-content/40">
                  {session.ipAddress ?? t("unknownIp")} · {new Date(session.lastSeenAt).toLocaleString()}
                </div>
              </div>
              {session.current ? (
                <span className="badge badge-success badge-soft badge-sm">{t("currentSession")}</span>
              ) : (
                <button className="btn btn-ghost btn-xs text-error" onClick={async () => {
                  await api(`/api/account/sessions/${session.id}`, { method: "DELETE" });
                  setSessions((items) => items.filter((item) => item.id !== session.id));
                }} type="button">{t("revoke")}</button>
              )}
            </div>
          ))}
          {sessions.length === 0 && <p className="p-6 text-center text-xs text-base-content/40">{t("noSessions")}</p>}
        </div>
      </div>
    </article>
  );
}

function resizeAvatar(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("Invalid image"));
      image.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d");
        if (!context) return reject(new Error("Canvas unavailable"));
        const crop = Math.min(image.width, image.height);
        const sx = (image.width - crop) / 2;
        const sy = (image.height - crop) / 2;
        context.drawImage(image, sx, sy, crop, crop, 0, 0, size, size);
        resolve(canvas.toDataURL("image/webp", 0.82));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
