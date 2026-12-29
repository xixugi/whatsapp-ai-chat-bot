# WhatsApp AI Chat Bot

AI takeover untuk nomor WhatsApp pribadi dengan prinsip **human-first**. Bot ini tidak dirancang untuk membalas sepanjang waktu: AI hanya mengambil alih setelah kamu mengaktifkan mode BRB, dan akan mengembalikan kontrol chat ke manusia ketika kamu membalas secara manual.

## Daftar Isi

- [Fitur](#fitur)
- [Cara Kerja](#cara-kerja)
- [Stack Teknologi](#stack-teknologi)
- [Persyaratan](#persyaratan)
- [Instalasi](#instalasi)
- [Konfigurasi](#konfigurasi)
- [Menjalankan Aplikasi](#menjalankan-aplikasi)
- [Menghubungkan WhatsApp](#menghubungkan-whatsapp)
- [Mode Takeover](#mode-takeover)
- [Command WhatsApp](#command-whatsapp)
- [Dashboard](#dashboard)
- [API Admin](#api-admin)
- [WebSocket](#websocket)
- [Persona dan Bahasa](#persona-dan-bahasa)
- [Struktur Proyek](#struktur-proyek)
- [Testing dan Build](#testing-dan-build)
- [Keamanan](#keamanan)
- [Backup dan Recovery](#backup-dan-recovery)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Batasan dan Risiko](#batasan-dan-risiko)
- [Lisensi](#lisensi)

## Fitur

- AI nonaktif secara default.
- Takeover global melalui `!brb` atau dashboard.
- Pause global melalui `!back`, `!stop`, atau dashboard.
- Pause/resume satu chat tanpa memengaruhi chat lain.
- Balasan manual pemilik otomatis mem-pause AI pada chat terkait.
- Balasan AI dibatalkan jika pemilik mengambil alih saat AI sedang menyusun respons.
- Debounce agar beberapa pesan berurutan tidak menghasilkan beberapa balasan terpisah.
- Konteks percakapan singkat tersimpan secara lokal.
- Persona santai laki-laki muda 20-an.
- Bahasa dan dialek mengikuti pesan terbaru.
- Dukungan bahasa Indonesia santai, bahasa Jawa, bahasa formal, dan bahasa lain.
- Riwayat lama tidak dipakai untuk mempertahankan bahasa/dialek yang sudah tidak dipakai pengirim.
- Channel/newsletter WhatsApp diabaikan untuk mencegah error `401`.
- Grup dinonaktifkan secara default.
- Whitelist nomor tertentu untuk membatasi cakupan AI.
- Dashboard lokal dengan pembaruan status real-time melalui WebSocket.
- Gemini API ditetapkan melalui environment, sehingga model dapat diganti tanpa mengubah kode.

## Cara Kerja

1. WhatsApp terhubung melalui Baileys dengan sesi multi-file.
2. Semua pesan dari chat pribadi diproses lokal.
3. AI tetap diam ketika mode global belum aktif.
4. Saat `!brb` dijalankan, state global berubah menjadi aktif.
5. Pesan masuk dari kontak memenuhi aturan whitelist/grup.
6. Pesan dikumpulkan selama `MESSAGE_DEBOUNCE_MS`.
7. Bahasa pesan terbaru dideteksi.
8. Gemini menerima isi pesan terbaru serta instruksi persona. Riwayat gaya lama tidak dikirim agar tidak memengaruhi bahasa.
9. Sebelum mengirim hasil, aplikasi memeriksa kembali apakah chat masih berada dalam mode AI.
10. Balasan manual pemilik mengubah chat menjadi `human`, sehingga AI berhenti untuk chat tersebut.
11. `!back` menghentikan seluruh takeover.

State disimpan atomik ke `STATE_FILE`. Runtime state dan status koneksi didistribusikan ke dashboard melalui WebSocket.

## Stack Teknologi

| Komponen | Teknologi |
| --- | --- |
| Runtime dan package manager | Bun 1.2+ |
| Bahasa | TypeScript |
| WhatsApp transport | `@whiskeysockets/baileys` |
| AI cloud | Gemini Developer API |
| HTTP API | Express |
| Realtime dashboard | WebSocket |
| Validasi konfigurasi | Zod |
| Logging | Pino |
| Testing | Bun Test |

## Persyaratan

- Bun `1.2` atau lebih baru.
- Nomor WhatsApp yang dapat dipasangkan sebagai linked device.
- API key Gemini dari Google AI Studio.
- Koneksi internet stabil.
- Komputer/server yang tetap menyala selama bot dibutuhkan.

Periksa Bun:

```powershell
bun --version
```

## Instalasi

1. Masuk ke folder proyek.
2. Pasang dependency:

```powershell
bun install
```

3. Salin file environment:

```powershell
Copy-Item .env.example .env
```

4. Isi `GEMINI_API_KEY`.
5. Ganti `ADMIN_TOKEN` dengan token panjang acak minimal 24 karakter.
6. Jalankan validasi awal:

```powershell
bun run typecheck
bun test
```

Jangan commit file `.env`, folder `auth`, atau folder `data`.

## Konfigurasi

| Variabel | Default | Fungsi |
| --- | --- | --- |
| `GEMINI_API_KEY` | wajib | API key Gemini. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Model Gemini yang dipanggil. |
| `HOST` | `127.0.0.1` | Alamat bind dashboard/API. |
| `PORT` | `3100` | Port dashboard/API. |
| `ADMIN_TOKEN` | wajib, 24+ karakter | Autentikasi HTTP API dan WebSocket. |
| `DEFAULT_GLOBAL_AI` | `false` | Status AI saat state baru dibuat. |
| `AUTO_PAUSE_ON_HUMAN_REPLY` | `true` | Pause per chat saat pemilik membalas manual. |
| `ALLOW_GROUPS` | `false` | Mengizinkan AI membalas grup. |
| `MESSAGE_DEBOUNCE_MS` | `1500` | Waktu tunggu sebelum merespons rangkaian pesan. |
| `MAX_CONTEXT_MESSAGES` | `12` | Jumlah pesan disimpan untuk dashboard/state lokal. |
| `AI_ALLOWED_JIDS` | kosong | Daftar nomor yang boleh diambil alih. |
| `TAKEOVER_EXPIRES_SECONDS` | `0` | Masa berlaku takeover chat; `0` berarti tanpa batas. |
| `AI_SYSTEM_PROMPT` | kosong | Aturan persona tambahan. |
| `AUTH_DIR` | `auth` | Folder kredensial Baileys. |
| `STATE_FILE` | `data/state.json` | File state percakapan. |
| `LOG_LEVEL` | `info` | Level Pino, misalnya `debug`, `info`, atau `warn`. |

Contoh whitelist:

```dotenv
AI_ALLOWED_JIDS=6281234567890@s.whatsapp.net,6289876543210@s.whatsapp.net
```

Jika `AI_ALLOWED_JIDS` kosong, seluruh chat pribadi yang tidak diblokir boleh menerima respons saat BRB aktif. Gunakan whitelist untuk pengujian atau keterbatasan kontrol.

Untuk membuat token acak di PowerShell:

```powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$rng.Dispose()
$token = -join ($bytes | ForEach-Object { $_.ToString("x2") })
$token
```

Tempel hasilnya ke `ADMIN_TOKEN` tanpa membagikannya.

## Menjalankan Aplikasi

Mode development dengan watch:

```powershell
bun run dev
```

Build dan mode produksi:

```powershell
bun run build
bun run start
```

Dashboard default:

```text
http://127.0.0.1:3100
```

Periksa koneksi:

```powershell
curl.exe http://127.0.0.1:3100/health
```

Contoh saat terhubung:

```json
{"ok":true,"whatsappConnected":true}
```

## Menghubungkan WhatsApp

1. Pastikan aplikasi berjalan.
2. Terminal menampilkan QR.
3. Buka WhatsApp di ponsel.
4. Buka **Perangkat tertaut**.
5. Pilih **Tautkan perangkat**.
6. Scan QR terminal.
7. Tunggu log `WhatsApp connected`.

Sesi tersimpan di `AUTH_DIR`. Setelah terhubung, restart biasanya tidak memerlukan scan ulang. Jika sesi logout atau rusak, hapus folder sesi secara spesifik lalu pair ulang:

```powershell
Remove-Item -Path .\auth -Recurse
```

Lakukan tindakan tersebut hanya jika siap menautkan ulang perangkat.

## Mode Takeover

State setiap chat:

| State | Arti |
| --- | --- |
| Global nonaktif | AI tidak membalas chat mana pun. |
| Global aktif, chat `ai` | AI boleh membalas. |
| Global aktif, chat `human` | AI diam untuk chat tersebut. |
| Manual reply terdeteksi | Chat otomatis menjadi `human` bila `AUTO_PAUSE_ON_HUMAN_REPLY=true`. |

Resume satu chat tetap membutuhkan mode global aktif. Artinya, `!resume` tidak dapat membatalkan `!back`.

Jika `TAKEOVER_EXPIRES_SECONDS` tidak nol, takeover chat dapat berakhir otomatis ketika `shouldAiReply` berikutnya dievaluasi.

## Command WhatsApp

Kirim command dari **Message yourself/chat pribadi sendiri**. Mengirim command melalui chat kontak akan membuat kontak melihat command tersebut.

| Command | Efek |
| --- | --- |
| `!brb` | Mengaktifkan takeover AI global. |
| `!back` | Mematikan takeover AI global. |
| `!stop` | Sama seperti `!back`. |
| `!pause` | Mem-pause chat tempat command diterima. |
| `!pause 6281234567890` | Mem-pause nomor tertentu. |
| `!resume` | Melanjutkan AI untuk chat saat ini. |
| `!resume 6281234567890` | Melanjutkan AI untuk nomor tertentu. |
| `!status` | Menampilkan status global dan chat. |

Cara kerja command outgoing tidak boleh dikacaukan dengan pesan dari AI. Aplikasi memberi message ID khusus untuk pesan bot agar pesan outgoing buatan sistem tidak dianggap sebagai jawaban manual pemilik.

## Dashboard

Buka `http://127.0.0.1:3100`, lalu masukkan `ADMIN_TOKEN`.

Dashboard menyediakan:

- status koneksi WhatsApp;
- status global AI;
- tombol **Saya BRB — aktifkan AI**;
- tombol **Saya kembali — pause semua**;
- daftar percakapan terbaru;
- tombol pause/resume per chat;
- pembaruan real-time.

Token dashboard disimpan hanya di `sessionStorage` browser. Tutup tab atau sesi browser untuk menghapusnya dari browser saat perangkat tidak lagi digunakan.

## API Admin

Semua endpoint `/api` memerlukan header:

```text
x-admin-token: <ADMIN_TOKEN>
```

### `GET /health`

Endpoint publik untuk health check:

```http
GET /health
```

Respons:

```json
{
  "ok": true,
  "whatsappConnected": true
}
```

### `GET /api/state`

Mengembalikan state takeover, percakapan, dan status runtime.

```powershell
curl.exe `
  -H "x-admin-token: TOKEN_ANDA" `
  http://127.0.0.1:3100/api/state
```

### `POST /api/takeover`

Aktifkan atau matikan takeover global.

```json
{"enabled": true}
```

### `POST /api/chats/:jid`

Pause/resume satu JID.

```http
POST /api/chats/6281234567890%40s.whatsapp.net
Content-Type: application/json
x-admin-token: TOKEN_ANDA

{"enabled": false}
```

JID yang didukung:

- `...@s.whatsapp.net`;
- `...@lid`;
- `...@g.us`, bila grup diaktifkan.

Respons error:

- `401` — token salah atau tidak ada.
- `400` — body/JID tidak valid.
- `500` — kesalahan server internal.

## WebSocket

Koneksi:

```text
ws://127.0.0.1:3100/ws?token=<ADMIN_TOKEN>
```

Setelah terautentikasi, WebSocket menerima snapshot JSON:

```json
{
  "state": {
    "globalAiEnabled": false,
    "takeoverActive": false,
    "conversations": []
  },
  "runtime": {
    "connected": true,
    "pairingRequired": false
  }
}
```

Snapshot berikutnya dikirim ketika state atau status runtime berubah.

## Persona dan Bahasa

Persona bawaan:

- laki-laki Indonesia umur 20-an;
- santai dan hangat;
- tidak memakai gaya customer service;
- biasanya menjawab 1–3 kalimat;
- menanggapi cerita sebelum menawarkan pertanyaan lanjutan;
- mengikuti singkatan, energi, panjang, dan formalitas pesan.

Bahasa pesan terbaru menjadi sumber utama:

- pesan Indonesia dibalas Indonesia;
- pesan Jawa dibalas Jawa Latin;
- pesan formal dibalas formal;
- bahasa lain mengikuti bahasa pengirim.

Jika hasil AI terdeteksi memakai bahasa yang berbeda, respons ditulis ulang sebelum dikirim.

Gunakan `AI_SYSTEM_PROMPT` hanya untuk aturan persona tambahan, misalnya:

```dotenv
AI_SYSTEM_PROMPT=Panggil lawan bicara "bro" hanya kalau gaya pesannya santai. Jangan pernah menjanjikan jadwal.
```

AI tidak perlu menyebut dirinya bot tanpa ditanya, tetapi harus jujur jika kontak secara langsung menanyakan identitasnya. Jangan mengandalkan sistem untuk memanipulasi pihak lain atau menyamar dalam skema penipuan.

## Struktur Proyek

```text
.
├── public/
│   └── index.html        # Dashboard browser
├── src/
│   ├── admin-server.ts   # HTTP API, WebSocket, dashboard
│   ├── config.ts         # Validasi environment
│   ├── gemini-client.ts  # Prompt, bahasa, rewrite, Gemini API
│   ├── index.ts          # Entry point dan graceful shutdown
│   ├── state-store.ts    # Persisted takeover/conversation state
│   ├── takeover-controller.ts
│   ├── types.ts
│   └── whatsapp-bot.ts   # Baileys events, commands, manual takeover
├── tests/
│   ├── gemini-client.test.ts
│   └── state-store.test.ts
├── .env.example
├── bun.lock
├── package.json
└── tsconfig.json
```

## Testing dan Build

Jalankan semua test:

```powershell
bun test
```

Periksa tipe:

```powershell
bun run typecheck
```

Buat bundle produksi:

```powershell
bun run build
```

Hasil build disimpan di `dist/`.

Saran urutan sebelum deploy:

```powershell
bun test
bun run typecheck
bun run build
```

## Keamanan

- Biarkan `HOST=127.0.0.1` kecuali dashboard dilindungi reverse proxy terpercaya.
- Jangan memakai `ADMIN_TOKEN` dari file contoh.
- Rotasi token jika pernah dibagikan atau masuk log.
- Jangan commit `.env`.
- Folder `auth` berisi kredensial perangkat. Perlakukan sebagai rahasia penuh.
- Folder `data` dapat berisi isi percakapan. Batasi izin filesystem.
- Jangan membuka port API langsung ke internet.
- Untuk akses jarak jauh, gunakan tunnel atau reverse proxy dengan HTTPS dan autentikasi tambahan.
- Gunakan `AI_ALLOWED_JIDS` saat pengujian.
- Jangan memasukkan rahasia pribadi atau kredensial ke `AI_SYSTEM_PROMPT`.
- Gemini menerima teks pesan terbaru dan JID kontak. Pastikan pengguna memahami bahwa isi percakapan diproses oleh layanan cloud.
- Jangan gunakan Baileys untuk spam, penipuan, pengintaian, atau pengiriman massal.

Jika Gemini key bocor, rotasi key di Google AI Studio dan perbarui `.env`.

## Backup dan Recovery

Minimal backup:

```text
.env
auth/
data/state.json
```

Simpan backup di lokasi terenkripsi. Folder ini sengaja tidak masuk Git.

Untuk recovery:

1. Stop aplikasi.
2. Restore `.env`, `auth`, dan `data/state.json`.
3. Jalankan `bun install`.
4. Jalankan `bun run typecheck`.
5. Jalankan aplikasi dan cek `/health`.

Jika WhatsApp sudah menghapus linked device atau sesi kredensial rusak, restore mungkin gagal. Hapus hanya folder `auth` dan scan QR ulang.

## Deployment

### Lokal Windows

Gunakan PowerShell terpisah:

```powershell
bun install
bun run build
bun run start
```

Jalankan proses melalui terminal yang tidak otomatis tertutup. Untuk layanan persistensi, gunakan service manager pilihan yang aman, misalnya NSSM atau Windows Task Scheduler, lalu konfigurasikan working directory ke root proyek dan `bun run start` sebagai perintah.

### Linux Server

Baileys dan Bun harus dijalankan sebagai user non-root. Siapkan systemd service atau process manager, dengan:

- `WorkingDirectory` mengarah ke root proyek;
- environment disediakan dari `.env` yang tidak dapat dibaca user lain;
- auto-restart;
- rotasi log;
- backup terenkripsi `auth/` dan `data/`;
- monitoring `GET /health`.

Pastikan admin server tidak publik secara langsung bila tidak ada lapisan proteksi.

## Troubleshooting

### Port sudah dipakai

Pesan:

```text
Failed to start server. Is port ... in use?
```

Ganti `PORT` ke port kosong, misalnya `3100` atau `4173`, lalu restart aplikasi.

Cek listener di Windows:

```powershell
Get-NetTCPConnection -LocalPort 3100 -State Listen |
  Select-Object LocalAddress, LocalPort, OwningProcess
```

### `ADMIN_TOKEN must contain at least 24 characters`

Token terlalu pendek. Buat token baru minimal 24 karakter lalu restart aplikasi.

### WhatsApp tidak terhubung

- Pastikan ponsel online.
- Pastikan linked device tidak dikeluarkan dari WhatsApp.
- Cek log koneksi.
- Jika status `loggedOut`, hapus folder `auth` secara sengaja dan scan QR kembali.

### AI tidak menjawab

Cek:

1. `globalAiEnabled` harus `true`.
2. Chat tidak dalam mode manual.
3. JID kontak tidak diblok whitelist.
4. Sumber pesan bukan `@newsletter`.
5. `GEMINI_API_KEY` valid.
6. Model `GEMINI_MODEL` masih tersedia.
7. Kuota Gemini belum habis.
8. `/health` menunjukkan WhatsApp terhubung.

### `AI reply failed`

Logger harus menampilkan `error.message` setelah error diserialisasi. Kategori umum:

- `401/403` dari Gemini: key tidak valid atau tidak punya akses.
- `404`: model tidak tersedia; update `GEMINI_MODEL`.
- `429`: kuota atau rate limit.
- timeout: jaringan lambat, Gemini tidak merespons, atau endpoint bermasalah.

### Pesan tidak kembali ke mode AI setelah balasan manual

Ini disengaja. Setelah kamu membalas manual, AI tetap diam pada chat tersebut sampai chat di-`!resume`, resume dari dashboard, atau takeover global di-reset.

### Log `received error in ack` dengan status `401`

Pastikan JID bukan `@newsletter`. Aplikasi versi saat ini mengabaikan WhatsApp Channel/newsletter karena channel tidak mengizinkan reply biasa.

### Bahasa percakapan salah

Deteksi mengikuti pesan kontak terbaru. Pastikan proses runtime telah restart/reload. Jangan bergantung pada bahasa riwayat lama; kirim pesan terbaru dalam gaya yang diinginkan.

## Batasan dan Risiko

- Baileys adalah integrasi WhatsApp Web tidak resmi, bukan WhatsApp Business/Cloud API.
- Nomor dapat terkena rate limit, pembatasan linked device, atau blokir.
- Tidak ada jaminan free-tier Gemini selalu gratis atau selalu memiliki model yang sama.
- Gemini memproses teks pesan terbaru dan JID kontak melalui layanan cloud.
- Respons AI dapat salah dan perlu pengawasan.
- State hanya disimpan dalam satu file JSON; proyek ini bukan database multi-instance.
- Menjalankan lebih dari satu instance yang memakai folder `auth` yang sama tidak disarankan.
- Command dari perangkat harus dikirim secara disengaja; AI bukan pengganti keputusan hukum, finansial, medis, atau tindakan sensitif.

Jika memerlukan kanal resmi, dukungan bisnis, uptime SLA, atau deployment multi-instance, migrasikan ke WhatsApp Cloud API dan database bersama.

## Lisensi

MIT. Lihat file `LICENSE`.
