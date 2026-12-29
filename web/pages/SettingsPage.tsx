import { useEffect, useState } from "react";
import { api, put } from "../api.js";
import { Icon } from "../components/Icon.js";
import { SectionTitle } from "../components/SectionTitle.js";
import { WebhookLogPanel } from "../components/WebhookLogPanel.js";
import type { Snapshot, TenantSettings } from "../types.js";

export function SettingsPage({
  settings,
  run,
}: {
  settings: TenantSettings;
  run: (action: () => Promise<Snapshot>, message?: string) => Promise<void>;
}) {
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(settings.geminiModel);
  const [prompt, setPrompt] = useState(settings.systemPrompt);
  const [autoPause, setAutoPause] = useState(settings.autoPauseOnHumanReply);
  const [allowGroups, setAllowGroups] = useState(settings.allowGroups);
  const [debounce, setDebounce] = useState(settings.messageDebounceMs);
  const [allowedJids, setAllowedJids] = useState(settings.allowedJids.join(", "));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setModel(settings.geminiModel);
    setPrompt(settings.systemPrompt);
    setAutoPause(settings.autoPauseOnHumanReply);
    setAllowGroups(settings.allowGroups);
    setDebounce(settings.messageDebounceMs);
    setAllowedJids(settings.allowedJids.join(", "));
  }, [settings]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      await run(
        () =>
          put("/api/settings", {
            ...(apiKey ? { geminiApiKey: apiKey } : {}),
            geminiModel: model,
            systemPrompt: prompt,
            autoPauseOnHumanReply: autoPause,
            allowGroups,
            messageDebounceMs: debounce,
            allowedJids: allowedJids
              .split(",")
              .map((jid) => jid.trim())
              .filter(Boolean),
          }),
        "Pengaturan tersimpan aman.",
      );
      setApiKey("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-5 xl:flex-row xl:items-end xl:gap-12">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">Konfigurasi workspace</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">Atur AI sesuai cara kamu berkomunikasi.</h2>
        </div>
        <p className="max-w-sm text-xs leading-6 text-base-content/55">
          Kunci API disimpan terenkripsi. Perubahan hanya berlaku untuk workspace
          ini.
        </p>
      </div>

      <form className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_330px]" onSubmit={save}>
        <div className="flex flex-col gap-4">
          <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
        <SectionTitle
          eyebrow="Model & persona"
          title="Konfigurasi AI"
          action={
            <span className={`badge gap-2 border text-[10px] font-semibold ${settings.geminiKeyConfigured ? "badge-success badge-soft" : "badge-ghost border-base-300"}`}>
              <i className={`status size-2 ${settings.geminiKeyConfigured ? "status-success" : "status-neutral"}`} />
              {settings.geminiKeyConfigured ? "Key tersimpan" : "Key belum diisi"}
            </span>
          }
        />

        <div className="mt-7 grid gap-5 md:grid-cols-2">
          <label className="form-control gap-1.5">
            <span className="label-text font-semibold">Gemini API key</span>
            <div className="input input-bordered flex items-center gap-2">
              <Icon name="key" className="size-4 text-base-content/40" />
              <input className="min-w-0 flex-1 bg-transparent font-mono text-xs outline-none" value={apiKey} onChange={(event) => setApiKey(event.target.value)} type="password" placeholder={settings.geminiKeyConfigured ? "Key sudah tersimpan" : "AIza..."} autoComplete="off" />
            </div>
            <small className="text-[9px] leading-4 text-base-content/40">Kosongkan bila tidak ingin mengubah key.</small>
          </label>
          <label className="form-control gap-1.5">
            <span className="label-text font-semibold">Model Gemini</span>
            <input className="input input-bordered w-full" value={model} onChange={(event) => setModel(event.target.value)} />
          </label>
          <label className="form-control gap-1.5 md:col-span-2">
            <span className="label-text font-semibold">Persona tambahan</span>
            <textarea className="textarea textarea-bordered min-h-40 w-full leading-6" rows={7} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Jelaskan gaya bahasa, batasan, dan konteks yang perlu dipahami AI..." />
            <small className="text-[9px] leading-4 text-base-content/40">Gunakan instruksi ringkas dan spesifik agar hasil tetap konsisten.</small>
          </label>
        </div>
          </article>

          <article className="card card-border bg-base-100 p-5 shadow-xs sm:p-7">
            <SectionTitle eyebrow="Batas interaksi" title="Aturan percakapan" />
            <div className="mt-7 grid gap-5 md:grid-cols-2">
              <label className="form-control gap-1.5">
                <span className="label-text font-semibold">Debounce pesan</span>
                <div className="input input-bordered flex items-center gap-2">
                  <input className="min-w-0 flex-1 bg-transparent outline-none" type="number" min={0} max={30000} value={debounce} onChange={(event) => setDebounce(Number(event.target.value))} />
                  <span className="text-xs text-base-content/40">ms</span>
                </div>
                <small className="text-[9px] leading-4 text-base-content/40">Waktu tunggu sebelum AI menyusun balasan.</small>
              </label>
              <label className="form-control gap-1.5">
                <span className="label-text font-semibold">Nomor yang diizinkan</span>
                <input className="input input-bordered w-full" value={allowedJids} onChange={(event) => setAllowedJids(event.target.value)} placeholder="62812@s.whatsapp.net" />
                <small className="text-[9px] leading-4 text-base-content/40">Kosongkan untuk mengizinkan semua chat pribadi.</small>
              </label>
            </div>
          </article>
        </div>

        <aside className="xl:sticky xl:top-24">
          <article className="card card-border bg-base-100 p-5 pb-3 shadow-xs sm:p-6 sm:pb-3">
            <SectionTitle eyebrow="Perilaku" title="Kontrol otomatis" />
            <label className="label mt-5 cursor-pointer items-start justify-between gap-4 border-t border-base-200 px-0 py-5">
              <span className="label-text max-w-60"><strong className="block text-xs">Pause saat aku membalas</strong><small className="mt-1 block text-[9px] leading-4 text-base-content/45">AI berhenti untuk chat tersebut setelah balasan manual.</small></span>
              <input className="toggle toggle-accent" type="checkbox" checked={autoPause} onChange={(event) => setAutoPause(event.target.checked)} />
            </label>
            <label className="label cursor-pointer items-start justify-between gap-4 border-t border-base-200 px-0 py-5">
              <span className="label-text max-w-60"><strong className="block text-xs">Izinkan balasan grup</strong><small className="mt-1 block text-[9px] leading-4 text-base-content/45">Nonaktif secara default untuk mencegah balasan tak disengaja.</small></span>
              <input className="toggle toggle-accent" type="checkbox" checked={allowGroups} onChange={(event) => setAllowGroups(event.target.checked)} />
            </label>
          </article>

          <div className="mt-4 flex flex-col-reverse gap-3 rounded-box border border-base-300 bg-base-100 p-3 sm:flex-row sm:items-center sm:justify-between">
            {settings.geminiKeyConfigured && (
              <button
                className="btn btn-ghost btn-sm text-error"
                type="button"
                onClick={() => {
                  if (confirm("Hapus Gemini API key dari akun ini?")) {
                    void run(
                      () => api<Snapshot>("/api/settings/api-key", { method: "DELETE" }),
                      "API key dihapus dari akun.",
                    );
                  }
                }}
              >
                Hapus API key
              </button>
            )}
            <button className="btn btn-accent sm:ml-auto" disabled={busy}>
              <span>{busy ? "Menyimpan..." : "Simpan perubahan"}</span>
              {!busy && <Icon name="check" className="size-4" />}
            </button>
          </div>
          <div className="mt-4">
            <WebhookLogPanel logs={[]} />
          </div>
        </aside>
      </form>
    </section>
  );
}
