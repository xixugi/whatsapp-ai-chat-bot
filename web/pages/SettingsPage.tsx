import { useEffect, useState } from "react";
import { api, put } from "../api.js";
import { SectionTitle } from "../components/SectionTitle.js";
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
    <section className="card bg-base-100 shadow">
      <div className="card-body">
        <SectionTitle
          eyebrow="Workspace"
          title="Pengaturan AI"
          action={
            <div className={`badge ${settings.geminiKeyConfigured ? "badge-success" : "badge-ghost"}`}>
              {settings.geminiKeyConfigured ? "Key tersimpan" : "Key belum diisi"}
            </div>
          }
        />

        <form className="mt-4 grid gap-5 md:grid-cols-2" onSubmit={save}>
          <label className="form-control">
            <span className="label-text mb-1">Gemini API key</span>
            <input className="input input-bordered w-full transition-shadow focus:shadow-md" value={apiKey} onChange={(event) => setApiKey(event.target.value)} type="password" placeholder={settings.geminiKeyConfigured ? "•••• key sudah tersimpan" : "AIza..."} autoComplete="off" />
            <span className="label-text-alt mt-1 text-base-content/50">Disimpan terenkripsi. Kosongkan bila tidak ingin mengubah key.</span>
          </label>
          <label className="form-control">
            <span className="label-text mb-1">Model Gemini</span>
            <input className="input input-bordered w-full" value={model} onChange={(event) => setModel(event.target.value)} />
          </label>
          <label className="form-control md:col-span-2">
            <span className="label-text mb-1">Persona tambahan</span>
            <textarea className="textarea textarea-bordered w-full" rows={5} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Contoh: panggil teman hanya jika gaya pesannya santai…" />
          </label>
          <label className="form-control">
            <span className="label-text mb-1">Debounce pesan (ms)</span>
            <input className="input input-bordered w-full" type="number" min={0} max={30000} value={debounce} onChange={(event) => setDebounce(Number(event.target.value))} />
          </label>
          <label className="form-control">
            <span className="label-text mb-1">Nomor yang diizinkan</span>
            <input className="input input-bordered w-full" value={allowedJids} onChange={(event) => setAllowedJids(event.target.value)} placeholder="62812@s.whatsapp.net, 62813@s.whatsapp.net" />
            <span className="label-text-alt mt-1 text-base-content/50">Kosongkan untuk mengizinkan semua chat pribadi.</span>
          </label>

          <div className="grid gap-3 md:col-span-2 md:grid-cols-2">
            <label className="label cursor-pointer justify-start gap-4 rounded-box border border-base-300 p-4 transition-all hover:border-primary hover:bg-primary/5">
              <input className="toggle toggle-primary" type="checkbox" checked={autoPause} onChange={(event) => setAutoPause(event.target.checked)} />
              <span>
                <strong>Pause otomatis saat aku balas</strong>
                <small className="block text-base-content/55">AI berhenti untuk chat itu setelah balasan manual.</small>
              </span>
            </label>
            <label className="label cursor-pointer justify-start gap-4 rounded-box border border-base-300 p-4 transition-all hover:border-primary hover:bg-primary/5">
              <input className="toggle toggle-primary" type="checkbox" checked={allowGroups} onChange={(event) => setAllowGroups(event.target.checked)} />
              <span>
                <strong>Izinkan grup</strong>
                <small className="block text-base-content/55">Nonaktif secara default untuk mencegah balasan tak disengaja.</small>
              </span>
            </label>
          </div>

          <div className="card-actions justify-end md:col-span-2">
            {settings.geminiKeyConfigured && (
              <button
                className="btn btn-ghost text-error"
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
            <button className="btn btn-primary" disabled={busy}>
              {busy && <span className="loading loading-spinner" />}
              {busy ? "Menyimpan…" : "Simpan pengaturan"}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
