import { useEffect, useState, type FormEvent } from "react";
import { api, post } from "../api.js";
import { messageOf } from "../lib/format.js";
import { Icon } from "../components/Icon.js";
import { AiChatBubble } from "../components/AiChatBubble.js";

type Availability = "idle" | "checking" | "available" | "taken";

function passwordRules(password: string) {
  return [
    { label: "12+ karakter", valid: password.length >= 12 },
    { label: "Huruf kecil", valid: /[a-z]/.test(password) },
    { label: "Huruf besar", valid: /[A-Z]/.test(password) },
    { label: "Angka", valid: /\d/.test(password) },
    { label: "Simbol", valid: /[^A-Za-z0-9\s]/.test(password) },
  ];
}

export function AuthPage({ onSuccess }: { onSuccess: () => Promise<void> }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [code, setCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [usernameState, setUsernameState] = useState<Availability>("idle");
  const [emailState, setEmailState] = useState<Availability>("idle");
  const [recoveryStep, setRecoveryStep] = useState<0 | 1 | 2 | 3>(0);
  const rules = passwordRules(password);
  const strongPassword = rules.every((rule) => rule.valid);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  useEffect(() => {
    const username = displayName.trim();
    if (mode !== "register" || username.length < 2) {
      setUsernameState("idle");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setUsernameState("checking");
      void api<{ available: boolean }>(
        `/api/auth/username-available?username=${encodeURIComponent(username)}`,
        { signal: controller.signal },
      )
        .then(({ available }) =>
          setUsernameState(available ? "available" : "taken"),
        )
        .catch((caught: unknown) => {
          if (!controller.signal.aborted) setUsernameState("idle");
        });
    }, 350);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [displayName, mode]);

  useEffect(() => {
    const normalized = email.trim();
    if (
      mode !== "register" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
    ) {
      setEmailState("idle");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setEmailState("checking");
      void api<{ available: boolean }>(
        `/api/auth/email-available?email=${encodeURIComponent(normalized)}`,
        { signal: controller.signal },
      )
        .then(({ available }) =>
          setEmailState(available ? "available" : "taken"),
        )
        .catch(() => {
          if (!controller.signal.aborted) setEmailState("idle");
        });
    }, 350);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [email, mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    try {
      const response = await post<{
        requiresVerification?: boolean;
        email?: string;
      }>(`/api/auth/${mode}`, {
        email,
        password,
        ...(mode === "register" ? { displayName: data.get("displayName") } : {}),
      });
      if (response.requiresVerification && response.email) {
        setPendingEmail(response.email);
        setResendIn(60);
        return;
      }
      await onSuccess();
    } catch (caught) {
      const message = messageOf(caught);
      if (mode === "login" && message.includes("belum diverifikasi")) {
        setPendingEmail(email);
        setResendIn(0);
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await post("/api/auth/verify-email", { email: pendingEmail, code });
      await onSuccess();
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError("");
    try {
      await post("/api/auth/resend-verification", { email: pendingEmail });
      setResendIn(60);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function requestPasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await post("/api/auth/forgot-password", { email });
      setRecoveryStep(2);
      setResendIn(60);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await post("/api/auth/reset-password", { email, code, password });
      setRecoveryStep(3);
      setCode("");
      setPassword("");
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function resendPasswordReset() {
    setBusy(true);
    setError("");
    try {
      await post("/api/auth/forgot-password", { email });
      setResendIn(60);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-base-200 lg:grid-cols-[1.08fr_.92fr]">
      <section className="hidden min-h-screen flex-col overflow-hidden bg-neutral px-12 py-11 text-neutral-content lg:flex xl:px-20">
        <a className="flex items-center gap-3 text-neutral-content" href="/">
          <span className="grid size-10 place-items-center rounded-xl bg-accent font-black text-accent-content">W</span>
          <div>
            <strong className="block text-base">Wabot</strong>
            <span className="block text-[10px] text-neutral-content/45">Human-first assistant</span>
          </div>
        </a>

        <div className="mt-[12vh] max-w-2xl">
          <span className="badge badge-accent badge-outline gap-2 text-xs">
            <span className="status status-success size-2" />
            Tetap responsif, tetap jadi kamu
          </span>
          <h1 className="mt-6 text-5xl font-semibold leading-[1.05] tracking-[-0.04em] xl:text-6xl">
            Pesan tetap terjaga saat kamu sedang tidak di tempat.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-neutral-content/60">
            Hubungkan WhatsApp, atur gaya balasan, lalu aktifkan bantuan AI hanya
            untuk percakapan yang memang kamu inginkan.
          </p>
        </div>

        <div className="card mt-12 max-w-2xl border border-white/10 bg-white/5 shadow-none" aria-hidden="true">
          <div className="card-body gap-4 p-5">
          <div className="flex items-center justify-between border-b border-white/10 pb-3 text-[10px] font-semibold uppercase tracking-widest text-neutral-content/55">
            <span>Takeover aktif</span>
            <span className="flex items-center gap-2 text-success"><i className="status status-success size-2" /> Live</span>
          </div>
          <AiChatBubble
            message="Oke, nanti aku kabari lagi ya. Makasih!"
            time="10:42"
          />
          <div className="stats stats-horizontal border border-white/10 bg-transparent shadow-none">
            <div className="stat p-4"><span className="stat-title text-neutral-content/35">Chat aktif</span><strong className="stat-value text-xl text-neutral-content">18</strong></div>
            <div className="stat p-4"><span className="stat-title text-neutral-content/35">Mode manual</span><strong className="stat-value text-xl text-neutral-content">03</strong></div>
            <div className="stat p-4"><span className="stat-title text-neutral-content/35">Perangkat</span><strong className="stat-value text-lg text-neutral-content">Online</strong></div>
          </div>
          </div>
        </div>

        <div className="mt-auto flex flex-wrap gap-x-6 gap-y-3 pt-12 text-xs text-neutral-content/45">
          <span className="flex items-center gap-2"><Icon name="check" className="size-4 text-success" /> QR langsung dari dashboard</span>
          <span className="flex items-center gap-2"><Icon name="key" className="size-4 text-success" /> API key tetap milikmu</span>
          <span className="flex items-center gap-2"><Icon name="chat" className="size-4 text-success" /> Kontrol per percakapan</span>
        </div>
      </section>

      <section className="flex min-h-screen flex-col bg-base-100 px-6 py-7 sm:px-10 lg:px-12 xl:px-20">
        <div className="lg:hidden">
          <a className="flex items-center gap-3" href="/">
            <span className="grid size-10 place-items-center rounded-xl bg-accent font-black text-accent-content">W</span>
            <div><strong className="block">Wabot</strong><span className="block text-[10px] text-base-content/45">Human-first assistant</span></div>
          </a>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-12 lg:py-8">
          {recoveryStep > 0 ? (
            <>
              <div className="mb-8 grid size-12 place-items-center rounded-box bg-accent/10 text-accent">
                <Icon name={recoveryStep === 3 ? "check" : "key"} />
              </div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">
                Pemulihan akun
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                {recoveryStep === 1
                  ? "Lupa password?"
                  : recoveryStep === 2
                    ? "Buat password baru"
                    : "Password berhasil diubah"}
              </h2>
              {recoveryStep === 1 && (
                <>
                  <p className="mt-3 text-sm leading-6 text-base-content/55">
                    Masukkan email akun. Jika terdaftar, kami akan mengirim kode
                    reset 6 digit.
                  </p>
                  <form className="mt-8 flex flex-col gap-4" onSubmit={requestPasswordReset}>
                    <label className="form-control gap-1.5">
                      <span className="label-text font-semibold">Email</span>
                      <input
                        className="input input-bordered w-full"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        type="email"
                        autoComplete="email"
                        placeholder="kamu@example.com"
                        required
                        autoFocus
                      />
                    </label>
                    {error && <div role="alert" className="alert alert-error text-sm">{error}</div>}
                    <button className="btn btn-accent mt-2 w-full" disabled={busy}>
                      {busy ? "Mengirim..." : "Kirim kode reset"}
                    </button>
                  </form>
                </>
              )}
              {recoveryStep === 2 && (
                <>
                  <p className="mt-3 text-sm leading-6 text-base-content/55">
                    Masukkan kode yang dikirim ke{" "}
                    <strong className="font-mono text-xs text-base-content">{email}</strong>{" "}
                    dan password baru.
                  </p>
                  <form className="mt-8 flex flex-col gap-4" onSubmit={resetPassword}>
                    <label className="form-control gap-1.5">
                      <span className="label-text font-semibold">Kode reset</span>
                      <input
                        className="input input-bordered w-full text-center font-mono text-xl tracking-[0.45em]"
                        value={code}
                        onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="\d{6}"
                        minLength={6}
                        maxLength={6}
                        required
                        autoFocus
                        placeholder="000000"
                      />
                    </label>
                    <div className="form-control gap-1.5">
                      <span className="label-text font-semibold">Password baru</span>
                      <input
                        className={`input input-bordered w-full ${password && !strongPassword ? "input-error" : strongPassword ? "input-success" : ""}`}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        type="password"
                        autoComplete="new-password"
                        minLength={12}
                        maxLength={256}
                        required
                        placeholder="Minimal 12 karakter kuat"
                      />
                      <progress
                        className={`progress h-1 w-full ${strongPassword ? "progress-success" : password ? "progress-warning" : ""}`}
                        value={rules.filter((rule) => rule.valid).length}
                        max={rules.length}
                      />
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[9px]">
                        {rules.map((rule) => (
                          <span className={rule.valid ? "text-success" : "text-base-content/35"} key={rule.label}>
                            {rule.valid ? "✓ " : "○ "}{rule.label}
                          </span>
                        ))}
                      </div>
                    </div>
                    {error && <div role="alert" className="alert alert-error text-sm">{error}</div>}
                    <button className="btn btn-accent mt-2 w-full" disabled={busy || !strongPassword || code.length !== 6}>
                      {busy ? "Memproses..." : "Reset password"}
                    </button>
                  </form>
                  <button
                    className="btn btn-ghost btn-sm mt-4 px-0"
                    disabled={busy || resendIn > 0}
                    type="button"
                    onClick={() => void resendPasswordReset()}
                  >
                    {resendIn > 0 ? `Kirim ulang dalam ${resendIn}s` : "Kirim ulang kode"}
                  </button>
                </>
              )}
              {recoveryStep === 3 && (
                <>
                  <p className="mt-3 text-sm leading-6 text-base-content/55">
                    Semua sesi lama telah keluar. Kamu bisa masuk dengan password
                    baru.
                  </p>
                  <button
                    className="btn btn-accent mt-8 w-full"
                    onClick={() => {
                      setRecoveryStep(0);
                      setMode("login");
                      setError("");
                    }}
                  >
                    Kembali ke halaman masuk
                  </button>
                </>
              )}
              {recoveryStep < 3 && (
                <button
                  className="link link-hover mt-5 text-xs text-base-content/45"
                  type="button"
                  onClick={() => {
                    setRecoveryStep(0);
                    setError("");
                    setCode("");
                    setPassword("");
                  }}
                >
                  Kembali ke login
                </button>
              )}
            </>
          ) : pendingEmail ? (
            <>
              <div className="mb-8 grid size-12 place-items-center rounded-box bg-accent/10 text-accent">
                <Icon name="key" />
              </div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">Satu langkah lagi</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Cek email kamu</h2>
              <p className="mt-3 text-sm leading-6 text-base-content/55">
                Masukkan kode 6 digit yang dikirim ke{" "}
                <strong className="font-mono text-xs text-base-content">{pendingEmail}</strong>.
              </p>
              <form className="mt-8 flex flex-col gap-4" onSubmit={verify}>
                <label className="form-control gap-2">
                  <span className="label-text font-semibold">Kode verifikasi</span>
                  <input
                    className="input input-bordered w-full text-center font-mono text-2xl tracking-[0.45em]"
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\d{6}"
                    minLength={6}
                    maxLength={6}
                    autoFocus
                    required
                    placeholder="000000"
                  />
                </label>
                {error && <div role="alert" className="alert alert-error text-sm">{error}</div>}
                <button className="btn btn-accent mt-2 w-full" disabled={busy || code.length !== 6}>
                  {busy ? <span className="loading loading-spinner loading-sm" /> : "Verifikasi & masuk"}
                </button>
              </form>
              <div className="mt-5 flex items-center justify-between text-xs">
                <button
                  className="btn btn-ghost btn-sm px-0"
                  disabled={busy || resendIn > 0}
                  onClick={() => void resend()}
                  type="button"
                >
                  {resendIn > 0 ? `Kirim ulang dalam ${resendIn}s` : "Kirim ulang kode"}
                </button>
                <button
                  className="link link-hover text-base-content/45"
                  disabled={busy}
                  type="button"
                  onClick={() => {
                    setPendingEmail("");
                    setCode("");
                    setError("");
                  }}
                >
                  Ganti email
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">
                  {mode === "login" ? "Selamat datang kembali" : "Buat workspace"}
                </p>
                <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{mode === "login" ? "Masuk ke akunmu" : "Mulai dari sini"}</h2>
                <span className="mt-3 block text-sm leading-6 text-base-content/55">
                  {mode === "login"
                    ? "Kelola percakapan dan perangkat WhatsApp dari satu tempat."
                    : "Buat akun untuk menghubungkan WhatsApp dan menyiapkan AI."}
                </span>
              </div>

              <div className="tabs tabs-box mt-8 grid grid-cols-2 bg-base-200" role="tablist">
                <button role="tab" className={`tab ${mode === "login" ? "tab-active bg-accent! text-accent-content!" : ""}`} onClick={() => setMode("login")}>Masuk</button>
                <button role="tab" className={`tab ${mode === "register" ? "tab-active bg-accent! text-accent-content!" : ""}`} onClick={() => setMode("register")}>Daftar</button>
              </div>

              <a className="btn btn-outline mt-5 w-full font-medium" href="/api/auth/google">
                <span className="text-base font-black text-info">G</span>
                Lanjutkan dengan Google
              </a>
              <div className="divider text-[10px] uppercase tracking-widest text-base-content/35">atau gunakan email</div>

              <form className="flex flex-col gap-4" onSubmit={submit}>
                {mode === "register" && (
                  <div className="form-control gap-1.5">
                    <label className="label-text font-semibold" htmlFor="display-name">Username</label>
                    <div className={`input input-bordered flex w-full items-center gap-2 ${
                      usernameState === "taken" ? "input-error" : usernameState === "available" ? "input-success" : ""
                    }`}>
                      <input
                        id="display-name"
                        className="min-w-0 flex-1 bg-transparent outline-none"
                        name="displayName"
                        value={displayName}
                        onChange={(event) => setDisplayName(event.target.value)}
                        minLength={2}
                        maxLength={80}
                        required
                        autoComplete="username"
                        placeholder="Nama unik kamu"
                      />
                      {usernameState === "checking" && <span className="loading loading-spinner loading-xs" />}
                      {usernameState === "available" && <Icon name="check" className="size-4 text-success" />}
                    </div>
                    <small className={`text-[10px] ${
                      usernameState === "taken" ? "text-error" :
                      usernameState === "available" ? "text-success" :
                      "text-base-content/40"
                    }`}>
                      {usernameState === "taken"
                        ? "Username sudah digunakan. Coba nama lain."
                        : usernameState === "available"
                          ? "Username tersedia."
                          : "Username harus unik. Spasi di awal/akhir dan huruf besar tidak dibedakan."}
                    </small>
                  </div>
                )}
                <div className="form-control gap-1.5">
                  <label className="label-text font-semibold" htmlFor="email">Email</label>
                  <div className={`input input-bordered flex w-full items-center gap-2 ${
                    mode === "register" && emailState === "taken"
                      ? "input-error"
                      : mode === "register" && emailState === "available"
                        ? "input-success"
                        : ""
                  }`}>
                    <input
                      id="email"
                      className="min-w-0 flex-1 bg-transparent outline-none"
                      name="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="kamu@example.com"
                    />
                    {mode === "register" && emailState === "checking" && <span className="loading loading-spinner loading-xs" />}
                    {mode === "register" && emailState === "available" && <Icon name="check" className="size-4 text-success" />}
                  </div>
                  {mode === "register" && (
                    <small className={`text-[10px] ${
                      emailState === "taken" ? "text-error" :
                      emailState === "available" ? "text-success" :
                      "text-base-content/40"
                    }`}>
                      {emailState === "taken"
                        ? "Email sudah terdaftar. Gunakan email lain atau masuk."
                        : emailState === "available"
                          ? "Email tersedia."
                          : "Kami akan mengirim kode verifikasi 6 digit ke email ini."}
                    </small>
                  )}
                </div>
                <div className="form-control gap-1.5">
                  <label className="label-text font-semibold" htmlFor="password">Password</label>
                  <input
                    id="password"
                    className={`input input-bordered w-full ${mode === "register" && password && !strongPassword ? "input-error" : mode === "register" && strongPassword ? "input-success" : ""}`}
                    name="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    type="password"
                    minLength={mode === "register" ? 12 : 1}
                    maxLength={256}
                    required
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    placeholder={mode === "register" ? "Minimal 12 karakter kuat" : "Password akun"}
                  />
                  {mode === "login" && (
                    <button
                      className="link link-hover mt-1 self-end text-[10px] text-accent"
                      type="button"
                      onClick={() => {
                        setRecoveryStep(1);
                        setPassword("");
                        setError("");
                      }}
                    >
                      Lupa password?
                    </button>
                  )}
                  {mode === "register" && (
                    <>
                      <progress
                        className={`progress h-1 w-full ${strongPassword ? "progress-success" : password ? "progress-warning" : ""}`}
                        value={rules.filter((rule) => rule.valid).length}
                        max={rules.length}
                      />
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[9px]">
                        {rules.map((rule) => (
                          <span className={rule.valid ? "text-success" : "text-base-content/35"} key={rule.label}>
                            <span className="mr-1">{rule.valid ? "✓" : "○"}</span>
                            {rule.label}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </div>
                {error && <div role="alert" className="alert alert-error text-sm">{error}</div>}
                <button
                  className="btn btn-accent mt-2 w-full justify-between"
                  disabled={
                    busy ||
                    (mode === "register" &&
                      (usernameState !== "available" ||
                        emailState !== "available" ||
                        !strongPassword))
                  }
                >
                  <span>{busy ? "Memproses..." : mode === "login" ? "Masuk ke workspace" : "Kirim kode verifikasi"}</span>
                  {!busy && <Icon name="arrow" className="size-4" />}
                </button>
              </form>

              <p className="mx-2 mt-6 text-center text-[10px] leading-5 text-base-content/35">
                Dengan melanjutkan, kamu tetap memegang kontrol penuh atas data dan
                percakapan di workspace.
              </p>
            </>
          )}
        </div>
        <div className="flex items-center justify-between text-[10px] text-base-content/40">
          <span>© 2026 Wabot</span>
          <a className="link-hover" href="mailto:support@xixugi.io">Butuh bantuan?</a>
        </div>
      </section>
    </div>
  );
}
