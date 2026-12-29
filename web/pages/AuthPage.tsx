import { useState, type FormEvent } from "react";
import { post } from "../api.js";
import { messageOf } from "../lib/format.js";

export function AuthPage({ onSuccess }: { onSuccess: () => Promise<void> }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    try {
      await post(`/api/auth/${mode}`, {
        email: data.get("email"),
        password: data.get("password"),
        ...(mode === "register" ? { displayName: data.get("displayName") } : {}),
      });
      await onSuccess();
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-base-200 lg:grid lg:grid-cols-2">
      <section className="hero hidden bg-neutral text-neutral-content lg:flex">
        <div className="hero-content max-w-3xl flex-col items-start p-12">
          <a className="flex items-center gap-3 text-xl font-bold" href="/">
            <span className="btn btn-primary btn-square btn-sm pointer-events-none">W</span>
            WhatsApp AI Chat Bot
          </a>
          <div className="my-auto">
            <div className="badge badge-primary badge-outline mb-5 animate-pulse motion-reduce:animate-none">
              Human-first automation
            </div>
            <h1 className="text-5xl font-bold leading-tight">
              Kalau kamu lagi nggak bisa balas, biar pesan tetap ada yang jaga.
            </h1>
            <p className="py-6 text-lg opacity-70">
              Hubungkan WhatsApp, atur persona, lalu aktifkan takeover hanya saat
              kamu BRB. Kontrol manual tetap selalu jadi prioritas.
            </p>
            <div className="flex flex-wrap gap-2">
              <div className="badge badge-lg">✓ QR di dashboard</div>
              <div className="badge badge-lg">✓ API key milikmu</div>
              <div className="badge badge-lg">✓ Pause per chat</div>
            </div>
          </div>
        </div>
      </section>

      <section className="hero min-h-screen bg-base-100">
        <div className="hero-content w-full max-w-lg flex-col items-stretch">
          <div className="card w-full bg-base-100 shadow-2xl transition-shadow duration-300 hover:shadow-[0_25px_60px_-20px_rgba(0,0,0,0.35)]">
            <div className="card-body">
              <div className="mb-2">
                <p className="text-xs font-bold uppercase tracking-widest text-primary">
                  {mode === "login" ? "Selamat datang kembali" : "Buat workspace"}
                </p>
                <h2 className="card-title mt-1 text-3xl">
                  {mode === "login" ? "Masuk ke akunmu" : "Mulai dengan akunmu"}
                </h2>
              </div>

              <div role="tablist" className="tabs tabs-box mb-4 grid grid-cols-2">
                <button role="tab" className={`tab ${mode === "login" ? "tab-active" : ""}`} onClick={() => setMode("login")}>Login</button>
                <button role="tab" className={`tab ${mode === "register" ? "tab-active" : ""}`} onClick={() => setMode("register")}>Daftar</button>
              </div>

              <a className="btn btn-outline w-full transition-transform hover:-translate-y-0.5" href="/api/auth/google">
                <span className="text-info text-lg">G</span>
                Lanjutkan dengan Google
              </a>
              <div className="divider">atau email</div>

              <form className="flex flex-col gap-4" onSubmit={submit}>
                {mode === "register" && (
                  <label className="form-control">
                    <span className="label-text mb-1">Nama</span>
                    <input className="input input-bordered w-full" name="displayName" minLength={2} required autoComplete="name" placeholder="Nama panggilan" />
                  </label>
                )}
                <label className="form-control">
                  <span className="label-text mb-1">Email</span>
                  <input className="input input-bordered w-full" name="email" type="email" required autoComplete="email" placeholder="kamu@example.com" />
                </label>
                <label className="form-control">
                  <span className="label-text mb-1">Password</span>
                  <input className="input input-bordered w-full" name="password" type="password" minLength={10} required autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder="Minimal 10 karakter" />
                </label>
                {error && <div role="alert" className="alert alert-error"><span>{error}</span></div>}
                <button className="btn btn-primary mt-2 w-full" disabled={busy}>
                  {busy && <span className="loading loading-spinner" />}
                  {busy ? "Memproses…" : mode === "login" ? "Masuk" : "Buat akun"}
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
