# WhatsApp AI Chat Bot

Aplikasi web multi-tenant untuk WhatsApp AI takeover dengan prinsip **human-first**. Setiap akun memiliki login, WhatsApp session, konfigurasi AI, API key, state takeover, QR pairing, dan riwayat percakapan sendiri.

AI tidak membalas sepanjang waktu. Pengguna mengaktifkannya ketika BRB. Ketika pengguna membalas satu chat secara manual, chat tersebut kembali ke mode manual tanpa memengaruhi chat lain.

## Daftar Isi

- [Fitur](#fitur)
- [Arsitektur](#arsitektur)
- [Stack](#stack)
- [Prasyarat](#prasyarat)
- [Development Lokal](#development-lokal)
- [Konfigurasi Server](#konfigurasi-server)
- [Login dan Google OAuth](#login-dan-google-oauth)
- [Alur Pengguna](#alur-pengguna)
- [Dashboard](#dashboard)
- [Pengaturan AI](#pengaturan-ai)
- [Perilaku Multi-Tenant](#perilaku-multi-tenant)
- [API](#api)
- [Database](#database)
- [Keamanan](#keamanan)
- [Deploy ke VPS](#deploy-ke-vps)
- [Backup dan Recovery](#backup-dan-recovery)
- [Operasi dan Monitoring](#operasi-dan-monitoring)
- [Scaling](#scaling)
- [Testing dan Build](#testing-dan-build)
- [Struktur Proyek](#struktur-proyek)
- [Troubleshooting](#troubleshooting)
- [Batasan](#batasan)
- [Lisensi](#lisensi)

## Fitur

### Akun dan isolasi

- Registrasi email + password.
- Login email + password.
- Login Google OAuth.
- Session login tersimpan di PostgreSQL.
- Cookie session `HttpOnly`, `SameSite=Lax`, dan secure di production.
- QR, auth WhatsApp, pesan, settings, dan takeover diisolasi per user.
- API key Gemini milik pengguna disimpan terenkripsi AES-256-GCM.

### WhatsApp

- QR pairing langsung di dashboard.
- Worker Baileys persisten untuk setiap pengguna yang terhubung.
- Sesi WhatsApp disimpan dalam folder khusus per UUID user.
- Putuskan/unlink dari dashboard.
- Reconnect otomatis bila koneksi tidak logout.
- Chat pribadi didukung.
- Grup nonaktif secara default.
- WhatsApp Channel/newsletter diabaikan.

### AI dan takeover

- AI nonaktif secara default.
- Mode BRB global.
- Pause/resume satu chat.
- Balasan manual pemilik otomatis mem-pause chat terkait.
- Balasan AI dibatalkan bila kontrol kembali ke pengguna saat respons sedang dibuat.
- API key dan model Gemini dikonfigurasi per akun.
- Persona tambahan per akun.
- Bahasa pesan terbaru menentukan gaya jawaban.
- Pencegahan campuran bahasa melalui rewrite sebelum pengiriman.
- Debounce pesan dan whitelist nomor per akun.

### Dashboard

- Vite + React.
- Komponen UI DaisyUI; tidak memakai stylesheet custom.
- UI login/register.
- Google OAuth.
- Status WhatsApp real-time via Server-Sent Events.
- QR code pairing.
- Mode BRB global.
- Daftar chat dan kontrol pause/resume.
- Settings AI.
- Pengaturan grup, debounce, whitelist, model, dan persona.

## Arsitektur

```text
Browser (Vite)
    |
    | HTTPS + HttpOnly session
    v
Caddy reverse proxy
    |
    v
Bun + Express
    |-- Auth and SaaS REST API
    |-- SSE status per tenant
    |-- Tenant worker manager
    |       `-- 1 Baileys worker per connected user
    |             `-- Isolated WhatsApp auth directory
    |
    |-- PostgreSQL
    |     |-- users/login_sessions
    |     |-- tenant_settings encrypted key
    |     |-- conversations/messages
    |     `-- whatsapp runtime/audit
    |
    `-- Gemini API, BYOK per tenant
```

PostgreSQL menyimpan metadata dan state. Sesi kriptografis Baileys disimpan di volume filesystem terisolasi per user agar format bawaan Baileys tetap tersimpan tanpa transformasi.

Satu proses Bun mengelola banyak worker Baileys di VPS. Baileys membutuhkan proses persisten, sehingga serverless function dengan durasi pendek tidak cocok.

## Stack

| Lapisan | Teknologi |
| --- | --- |
| Runtime | Bun 1.4+ |
| Backend | TypeScript + Express |
| Frontend | Vite + React |
| UI component | DaisyUI 5 + Tailwind CSS 4 |
| Database | PostgreSQL 17 |
| WhatsApp | `@whiskeysockets/baileys` |
| AI | Gemini Developer API, BYOK |
| Realtime UI | Server-Sent Events |
| Reverse proxy | Caddy |
| Container | Docker Compose |
| Password hashing | Argon2 |
| Secret encryption | AES-256-GCM |
| Validation | Zod |
| Tests | Bun Test |

## Prasyarat

### Lokal

- Bun `1.2+`.
- PostgreSQL `14+`, direkomendasikan 17.
- Node.js tidak diperlukan; proyek memakai Bun.

### Produksi

- VPS Linux 2 GB RAM atau lebih untuk jumlah user awal.
- Docker Engine + Docker Compose plugin.
- Domain dan DNS A/AAAA record menuju VPS.
- Port 80/443 terbuka.
- Ruang disk persisten untuk PostgreSQL dan sesi WhatsApp.

## Development Lokal

```powershell
bun install
Copy-Item .env.example .env
```

Untuk development, gunakan PostgreSQL lokal. Script berikut meminta password admin
PostgreSQL melalui input tersembunyi, membuat user/database `wa_bot`, dan menulis
password aplikasi acak ke `.env`:

```powershell
bun run dev:db
```

PostgreSQL lokal harus sudah berjalan pada `127.0.0.1:5432`.

Jika password role admin `postgres` lupa atau tidak diketahui, buka PowerShell
sebagai **Administrator** dan jalankan:

```powershell
bun run dev:db:reset-password
bun run dev:db
```

Reset password membuat backup sementara `pg_hba.conf`, hanya membuka koneksi
localhost selama proses, dan memulihkan konfigurasi autentikasi setelah selesai.

Ubah konfigurasi menjadi:

```dotenv
NODE_ENV=development
HOST=127.0.0.1
PORT=3100
APP_URL=http://127.0.0.1:5173
COOKIE_SECURE=false
DATABASE_URL=postgres://wa_bot:<password-app-yang-dibuat-script>@127.0.0.1:5432/wa_bot
MASTER_ENCRYPTION_KEY=<64 karakter hex>
```

Buat master key:

```powershell
openssl rand -hex 32
```

Jika `openssl` tidak tersedia, gunakan PowerShell:

```powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$rng.Dispose()
-join ($bytes | ForEach-Object { $_.ToString("x2") })
```

Pastikan PostgreSQL berjalan, lalu:

```powershell
bun run dev
```

Buka:

```text
http://127.0.0.1:5173
```

Vite mem-proxy `/api` ke backend `127.0.0.1:3100`.

Jalankan backend/frontend terpisah bila perlu:

```powershell
bun run dev:server
bun run dev:web
```

## Konfigurasi Server

### Variabel platform

| Variabel | Wajib | Fungsi |
| --- | --- | --- |
| `DATABASE_URL` | Ya | URL PostgreSQL. |
| `APP_URL` | Ya | URL publik utama, dipakai CSRF dan OAuth redirect. |
| `MASTER_ENCRYPTION_KEY` | Ya | 32-byte hex untuk mengenkripsi API key tenant. |
| `HOST` | Tidak | Default `0.0.0.0`. |
| `PORT` | Tidak | Default `3100`. |
| `SESSION_DAYS` | Tidak | Masa login session, default 14 hari. |
| `COOKIE_SECURE` | Production | `true` ketika memakai HTTPS. |
| `SUPER_ADMIN_EMAIL` | Tidak | Email akun yang boleh membuka dashboard Super Admin. |
| `RESEND_API_KEY` | Registrasi email | API key Resend untuk mengirim kode OTP. |
| `EMAIL_FROM` | Registrasi email | Sender domain terverifikasi, default `Wabot <noreply@xixugi.io>`. |
| `EMAIL_OTP_MINUTES` | Tidak | Masa berlaku OTP, default 10 menit. |
| `WHATSAPP_AUTH_DIR` | Tidak | Root volume auth per tenant. |
| `LOG_LEVEL` | Tidak | Level Pino. |
| `NODE_ENV` | Ya production | Gunakan `production`. |

### Google OAuth

| Variabel | Fungsi |
| --- | --- |
| `GOOGLE_CLIENT_ID` | OAuth client ID. |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret. |
| `GOOGLE_REDIRECT_URI` | Callback backend, misalnya `https://domain/api/auth/google/callback`. |

Jika ketiganya tidak dikonfigurasi, login email/password tetap bekerja. UI masih menampilkan tombol Google; klik akan menampilkan error konfigurasi dari backend.

### Super Admin

Set `SUPER_ADMIN_EMAIL` ke email akun pengelola. Hak akses diverifikasi kembali
oleh backend pada setiap request admin dan tidak dapat diberikan dari UI.

Dashboard Super Admin menyediakan:

- ringkasan pengguna, sesi, worker, WhatsApp, AI, dan traffic pesan;
- status server, database, uptime, penggunaan memory, request, dan error rate;
- pencarian dan filter pengguna;
- suspend/aktivasi akun, revoke seluruh sesi, dan pause AI per pengguna;
- audit trail aktivitas tanpa menampilkan isi pesan pengguna.

Akunnya harus login ulang setelah `SUPER_ADMIN_EMAIL` diubah atau container
direcreate agar payload profil memuat status admin terbaru.

### BYOK

Tidak ada `GEMINI_API_KEY` global. Setiap user memasukkan API key Gemini di dashboard. Kunci:

1. dikirim melalui HTTPS;
2. dienkripsi dengan master key;
3. disimpan sebagai ciphertext di `tenant_settings`;
4. tidak dikembalikan dalam response API;
5. didekripsi hanya di worker ketika diperlukan.

## Login dan Google OAuth

### Email/password

- Registrasi memerlukan email, username, dan password minimal 12 karakter.
- Username harus unik, dihitung case-insensitive dan mengabaikan spasi awal/akhir.
- Email harus unik dan dinormalisasi ke lowercase.
- Password harus memuat huruf besar, huruf kecil, angka, dan simbol.
- Registrasi email mengirim kode 6 digit dan baru membuat session setelah OTP valid.
- Password disimpan sebagai hash Argon2.
- Lupa password mengirim OTP 6 digit dan mencabut seluruh sesi setelah password
  berhasil diubah.
- Email dinormalisasi ke lowercase.
- Session random 256-bit di cookie; hash token disimpan di database.

### Google

#### 1. Buka Google Cloud Console

Buka `https://console.cloud.google.com/`, pilih proyek yang benar, atau klik
project selector lalu **New Project** untuk membuat proyek khusus Wabot.

Pastikan akun Google yang dipakai memiliki akses Owner/Editor pada proyek.

#### 2. Konfigurasi OAuth consent screen

1. Buka **APIs & Services → OAuth consent screen**.
2. Pilih **Google Auth Platform → Get started** jika layar awal muncul.
3. Pilih **External** untuk **User Type**.
4. Isi informasi aplikasi:
   - App name: `Wabot`
   - User support email: email pengelola
   - Developer contact email: email pengelola
5. Klik **Save and Continue**.

Untuk penggunaan produksi, tambahkan domain utama `xixugi.io` pada
**Authorized domains** ketika field tersebut tersedia.

#### 3. Tambahkan scope

Pada langkah **Scopes**, klik **Add or Remove Scopes** lalu pilih:

```text
openid
email
profile
```

Nama yang biasanya muncul di Google Cloud:

```text
openid
.../auth/userinfo.email
.../auth/userinfo.profile
```

Klik **Update**, lalu **Save and Continue**.

#### 4. Atur test user

Jika aplikasi masih berstatus **Testing**:

1. Buka tab **Audience** atau langkah **Test users**.
2. Klik **Add users**.
3. Tambahkan email Google yang akan dipakai untuk mencoba login.

Jika menggunakan mode **Production**, test user tidak diperlukan, tetapi aplikasi
perlu sesuai ketentuan consent Google dan mungkin memerlukan proses verifikasi.
Untuk deployment awal, mode Testing dengan test user lebih cepat.

#### 5. Buat OAuth client

1. Buka **APIs & Services → Credentials**.
2. Klik **Create Credentials → OAuth client ID**.
3. Pilih Application type: **Web application**.
4. Nama client: `Wabot Production`.
5. Pada **Authorized JavaScript origins**, klik **Add URI**:

```text
https://wabot.xixugi.io
```

6. Pada **Authorized redirect URIs**, klik **Add URI**:

```text
https://wabot.xixugi.io/api/auth/google/callback
```

7. Klik **Create**.
8. Salin **Client ID** dan **Client secret**.

Nilai redirect harus persis, termasuk `https`, nama host, path, dan tidak boleh
diakhiri slash tambahan.

#### 6. Isi konfigurasi server

Edit `.env` pada server:

```dotenv
APP_URL=https://wabot.xixugi.io
GOOGLE_CLIENT_ID=<client-id-dari-google>
GOOGLE_CLIENT_SECRET=<client-secret-dari-google>
GOOGLE_REDIRECT_URI=https://wabot.xixugi.io/api/auth/google/callback
```

`GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` hanya berada di backend. Jangan
menambahkan prefix `VITE_`, mengirimnya ke frontend, atau meng-commit `.env`.

#### 7. Restart container

```bash
docker compose up -d --force-recreate app
docker compose ps
docker compose logs app --tail=50
```

Jangan hanya me-reload Nginx. Environment aplikasi hanya dibaca saat container
dimulai.

#### 8. Uji login

1. Buka:

```text
https://wabot.xixugi.io
```

2. Klik **Lanjutkan dengan Google**.
3. Pilih akun yang sudah didaftarkan sebagai test user jika aplikasi masih
   berada dalam mode Testing.
4. Setujui consent screen.
5. Browser harus kembali ke:

```text
https://wabot.xixugi.io/dashboard
```

#### 9. Troubleshooting

##### `redirect_uri_mismatch`

Periksa bahwa nilai berikut sama persis dengan Authorized redirect URI di
Google Cloud:

```text
https://wabot.xixugi.io/api/auth/google/callback
```

Pastikan tidak memakai `http`, tidak memakai `www` kecuali memang didaftarkan,
dan tidak menambahkan slash pada akhir URI.

##### `access_denied` atau `Error 403: access_denied`

Jika consent screen masih Testing, tambahkan akun yang dipakai sebagai login ke
**Test users**, lalu coba kembali.

##### `Google OAuth belum dikonfigurasi`

Periksa ketiga environment variable berikut di `.env`:

```bash
grep '^GOOGLE_' .env
```

Jika nilainya sudah benar, recreate container:

```bash
docker compose up -d --force-recreate app
```

##### Login kembali ke halaman auth dengan `authError=google`

Periksa log backend untuk respons token/profile:

```bash
docker compose logs app --tail=100
```

Penyebab umum:

- client secret tidak cocok;
- callback URI berbeda;
- akun Google tidak berada dalam Test users;
- email Google belum terverifikasi.

Client secret yang pernah dibocorkan di chat, screenshot, issue, atau repository
harus di-rotate dari Google Cloud Console lalu diganti di `.env`.

## Alur Pengguna

1. Pengguna register/login.
2. Pengguna membuka Settings dan menyimpan Gemini API key miliknya.
3. Pengguna menekan **Tampilkan QR**.
4. Backend membuat worker tenant dan menulis QR ke state pengguna.
5. Dashboard menerima QR melalui SSE.
6. Pengguna scan dari **WhatsApp → Perangkat tertaut**.
7. Status menjadi connected.
8. Pengguna menekan **Saya BRB — aktifkan AI**.
9. Pesan masuk diproses sesuai pengaturan akun.
10. Balasan manual mem-pause chat itu.
11. Pengguna menekan **Saya kembali — pause semua**.

## Dashboard

### Overview

- Status koneksi.
- Mode global.
- QR pairing.
- Nomor/JID terhubung.
- Aksi disconnect.

### Percakapan

- Nama/kontak yang terakhir terlihat.
- JID.
- State AI/manual.
- Pause/resume per chat.

### Settings

- Gemini key terenkripsi.
- Model Gemini.
- Persona tambahan.
- Debounce.
- Whitelist JID.
- Pause otomatis saat pengguna membalas.
- Aktif/nonaktif grup.

## Pengaturan AI

### Model

Default:

```text
gemini-3.5-flash-lite
```

Model dapat diubah per user. Jika model tidak lagi tersedia, update model melalui dashboard.

### Persona

`systemPrompt` pengguna ditambahkan setelah prompt bawaan. Jangan memasukkan:

- password;
- API key;
- token;
- alamat/tindakan sensitif yang tidak boleh diketahui model;
- data tersembunyi pengguna.

### Bahasa

Bahasa pesan terbaru menjadi penentu utama. Riwayat gaya lama tidak dikirim sebagai konteks bahasa. Jika hasil AI terdeteksi berada dalam dialek berbeda, sistem mencoba satu rewrite sebelum mengirim.

### Identitas

AI tidak mengungkap identitas secara sukarela, tetapi wajib jujur bila kontak bertanya langsung apakah pesan dibalas AI/bot/asisten.

## Perilaku Multi-Tenant

Setiap request menentukan user dari cookie session.

Tenant isolation diterapkan pada query:

- user ID disertakan pada conversation, message, setting, dan audit query;
- session login hanya dapat mengambil user terkait;
- route chat memakai session user, bukan user ID dari body;
- event SSE menyimpan client per user;
- snapshot hanya dibuat untuk user yang berlangganan;
- auth folder WhatsApp menggunakan UUID user;
- encrypted API key milik user tidak pernah disertakan dalam API response.

Jangan jalankan beberapa instance dengan volume `WHATSAPP_AUTH_DIR` yang sama tanpa memastikan worker ownership. Model saat ini dirancang sebagai satu proses aplikasi aktif per set data.

## API

Semua API tenant memakai cookie session. Mutating request dari browser harus berasal dari `APP_URL`.

### Auth

| Endpoint | Method | Body |
| --- | --- | --- |
| `/api/auth/register` | POST | `{ email, password, displayName }` |
| `/api/auth/login` | POST | `{ email, password }` |
| `/api/auth/logout` | POST | - |
| `/api/auth/me` | GET | - |
| `/api/auth/google` | GET | redirect |
| `/api/auth/google/callback` | GET | OAuth callback |

### Tenant

| Endpoint | Method | Fungsi |
| --- | --- | --- |
| `/api/bootstrap` | GET | Snapshot settings/runtime/chat |
| `/api/events` | GET | SSE update tenant |
| `/api/whatsapp/pair` | POST | Buat worker dan QR |
| `/api/whatsapp/disconnect` | POST | Logout dan hapus sesi auth |
| `/api/settings` | PUT | Update setting |
| `/api/takeover` | POST | `{ enabled: boolean }` |
| `/api/chats/:jid` | POST | Pause/resume satu chat |

### Health

```http
GET /health
```

```json
{
  "ok": true,
  "service": "whatsapp-ai-chat-bot"
}
```

Health endpoint tidak mengungkap tenant data.

## Database

Migrasi awal ada di `migrations/001_initial.sql` dan dijalankan otomatis saat startup.

Tabel:

- `users`
- `login_sessions`
- `tenant_settings`
- `whatsapp_accounts`
- `conversations`
- `messages`
- `audit_events`

Migration ini menjalankan `CREATE ... IF NOT EXISTS` dan cocok untuk bootstrap awal. Perubahan production berikutnya sebaiknya dibuat sebagai file migration bernomor baru dan tidak mengubah migration yang sudah diterapkan tanpa strategi migrasi.

## Keamanan

### Wajib

- Gunakan HTTPS.
- `COOKIE_SECURE=true` di production.
- Jangan gunakan master key contoh.
- Jangan commit `.env`.
- Batasi akses folder/volume `whatsapp-auth`.
- Batasi akses database.
- Simpan backup PostgreSQL dan `whatsapp-auth` secara terenkripsi.
- Jangan memakai akun database dengan hak superuser untuk layanan jika tidak perlu.

### Master encryption key

`MASTER_ENCRYPTION_KEY` membungkus semua API key tenant. Kehilangan key membuat key AI tersimpan tidak dapat dibaca, tetapi tidak mengubah password atau sesi WhatsApp.

Rotasi key membutuhkan proses:

1. backup database;
2. hentikan write;
3. dekripsi ciphertext dengan key lama;
4. enkripsi ulang dengan key baru;
5. simpan ulang;
6. aktifkan key baru;
7. verifikasi setiap tenant.

Jangan mengganti key secara langsung tanpa re-encryption.

### Browser

- Cookie session `HttpOnly`.
- State OAuth dibuat acak dan disimpan cookie.
- Origin mutating request diverifikasi terhadap `APP_URL`.
- API key tidak pernah muncul kembali pada snapshot.

### Audit

`audit_events` menyimpan:

- register/login;
- Google login;
- mulai pairing/disconnect;
- perubahan setting;
- takeover global/per chat;
- health check.

Jangan memasukkan message body atau API key ke metadata audit.

## Deploy ke VPS

### 1. Siapkan DNS

Arahkan domain:

```text
wa.example.com -> IP VPS
```

Tunggu propagasi.

### 2. Clone dan environment

```bash
git clone <repository-url>
cd whatsapp-ai-chat-bot
cp .env.example .env
```

Isi:

```dotenv
DOMAIN=wa.example.com
APP_URL=https://wa.example.com
POSTGRES_PASSWORD=<password-database-acak>
MASTER_ENCRYPTION_KEY=<64-hex>
COOKIE_SECURE=true
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=https://wa.example.com/api/auth/google/callback
```

`POSTGRES_PASSWORD` wajib untuk Compose dan tidak ada di `.env.example` saat ini; tambahkan nilainya ke `.env` produksi.

Jangan ubah `HOST` container menjadi `127.0.0.1`; Compose menjalankan backend sebagai `0.0.0.0` agar Caddy dapat mengaksesnya.

### 3. Jalankan

```bash
docker compose up -d --build
```

Caddy otomatis meminta dan memperbarui sertifikat TLS selama DNS benar dan port 80/443 tersedia.

### 4. Verifikasi

```bash
docker compose ps
docker compose logs app --tail=100
curl https://wa.example.com/health
```

### 5. Update

```bash
git pull
docker compose up -d --build
```

### Catatan Caddy

Caddyfile:

```caddy
{$DOMAIN:wa.example.com} {
  encode zstd gzip
  reverse_proxy app:3100
}
```

SSE diteruskan secara streaming oleh reverse proxy.

## Backup dan Recovery

Backup:

1. volume PostgreSQL;
2. volume `whatsapp-auth`;
3. `.env`, khususnya `MASTER_ENCRYPTION_KEY`;
4. konfigurasi Caddy.

Contoh dump database:

```bash
docker compose exec -T postgres \
  pg_dump -U wa_bot -d wa_bot > backup.sql
```

Restore:

```bash
docker compose exec -T postgres \
  psql -U wa_bot -d wa_bot < backup.sql
```

Untuk auth volume:

```bash
docker run --rm \
  -v whatsapp-ai-chat-bot_whatsapp-auth:/source:ro \
  -v "$PWD/backup":/backup \
  alpine tar czf /backup/whatsapp-auth.tgz -C /source .
```

Nama volume aktual dapat dicek dengan:

```bash
docker volume ls
```

Enkripsi backup di lokasi terpisah. Jangan upload key dan backup ke tempat yang sama tanpa kontrol.

## Operasi dan Monitoring

Log:

```bash
docker compose logs -f app
```

Health:

```bash
curl -fsS https://wa.example.com/health
```

Database:

```bash
docker compose exec postgres pg_isready -U wa_bot -d wa_bot
```

Audit query contoh:

```sql
SELECT action, count(*)
FROM audit_events
WHERE created_at > now() - interval '24 hours'
GROUP BY action
ORDER BY count(*) DESC;
```

Pantau:

- RAM tiap worker Baileys;
- jumlah worker aktif;
- ukuran volume auth;
- ukuran tabel messages;
- error Gemini 429;
- reconnect WhatsApp;
- ruang disk PostgreSQL.

## Scaling

MVP ini cocok untuk satu container aplikasi. Sebelum menjalankan beberapa container, tambahkan:

- worker ownership/lease;
- distributed worker registry;
- Redis/pubsub untuk SSE;
- queue untuk outbound/reply;
- shared atau object storage auth state;
- session affinity/worker migration;
- per-tenant rate limit dan quota.

Tanpa itu, dua instance dapat membuka sesi WhatsApp tenant yang sama.

Database dapat dipindah ke managed PostgreSQL. Saat worker bertambah banyak, pisahkan container API dan pool worker dengan scheduler tenant-aware.

## Testing dan Build

```powershell
bun test
bun run typecheck
bun run build
```

Build:

- `dist/client` — bundle Vite;
- `dist/index.js` — backend Bun.

Tes saat ini meliputi:

- deteksi bahasa Indonesia/Jawa;
- deteksi output campuran;
- AES-256-GCM round trip;
- kegagalan decrypt dengan master key berbeda.

Tambahkan integration test PostgreSQL dan WebSocket/WhatsApp mock sebelum menganggap deployment produksi berskala tinggi.

## Struktur Proyek

```text
.
├── Caddyfile
├── Dockerfile
├── compose.yaml
├── migrations/
│   └── 001_initial.sql
├── src/
│   ├── auth-service.ts
│   ├── database.ts
│   ├── encryption.ts
│   ├── gemini-client.ts
│   ├── index.ts
│   ├── saas-config.ts
│   ├── saas-server.ts
│   ├── tenant-repository.ts
│   ├── tenant-types.ts
│   └── tenant-worker.ts
├── tests/
├── web/
│   ├── components/      # Shell dan komponen UI bersama
│   ├── hooks/           # State dashboard, SSE, dan actions
│   ├── lib/             # Format dan navigasi tab
│   ├── pages/           # Auth, overview, percakapan, settings
│   ├── App.tsx          # Orkestrator halaman
│   ├── api.ts
│   ├── main.tsx
│   ├── styles.css       # Hanya Tailwind import dan plugin DaisyUI
│   └── types.ts
├── vite.config.ts
└── package.json
```

## Troubleshooting

### Vite `ECONNABORTED` saat menyimpan

Ini biasanya terjadi ketika backend Bun restart saat file development berubah.
Request `PUT` settings memiliki retry sekali karena penyimpanannya idempotent.
Proxy Vite juga menggunakan timeout 120 detik. Tunggu backend kembali sehat lalu
periksa notifikasi di dashboard sebelum mengulang simpan.

### Panduan styling frontend

Gunakan komponen DaisyUI dan utility Tailwind langsung pada JSX. Jangan menambah:

- selector CSS custom;
- file component stylesheet;
- inline `style`;
- tema manual per komponen.

Tema global dikonfigurasi di `web/styles.css` melalui plugin DaisyUI. Saat membuat UI baru, pilih komponen DaisyUI yang tersedia terlebih dahulu, misalnya `card`, `btn`, `alert`, `input`, `badge`, `tabs`, `drawer`, `navbar`, atau `table`.

### Backend gagal: konfigurasi `.env`

Jalankan:

```powershell
bun src/index.ts
```

Penyebab umum:

- `DATABASE_URL` bukan URL PostgreSQL;
- master key bukan tepat 64 karakter hex;
- `APP_URL` tidak absolute;
- Google redirect URI tidak valid.

### `ECONNREFUSED` PostgreSQL

- Pastikan PostgreSQL berjalan.
- Pastikan hostname `postgres` digunakan di container.
- Untuk development host langsung, gunakan `127.0.0.1`.
- Periksa password/database.

### QR tidak muncul

- Klik **Tampilkan QR**.
- Cek log `app`.
- Pastikan `WHATSAPP_AUTH_DIR` writable.
- Pastikan SSE `/api/events` tidak diblok proxy.
- Hapus sesi lama hanya jika pengguna memang ingin pair ulang.

### WhatsApp tidak reconnect

- Jika linked device logout, server tidak akan reconnect ke sesi yang dicabut.
- Putuskan/unlink dari dashboard lalu pair ulang.
- Jangan menggunakan nomor yang sama dengan dua container aktif.

### Gemini tidak menjawab

- Cek key sudah tersimpan.
- Cek model masih tersedia.
- Cek quota/rate limit.
- Cek mode global aktif.
- Cek chat tidak dalam mode manual.
- Cek whitelist JID.
- Cek pesan bukan channel/newsletter.

### Error `401 received error in ack`

Status ini sering berasal dari percobaan reply ke WhatsApp Channel/newsletter. Aplikasi terbaru mengabaikan `@newsletter`.

### Google OAuth gagal

- Pastikan redirect URI persis sama.
- `APP_URL` harus memakai HTTPS production.
- Cek cookie secure dan reverse proxy.
- Cek Google OAuth consent screen/publish status.

### Port terpakai

Ubah bind host:

```dotenv
PORT=4173
```

Lalu sesuaikan Vite proxy dan Caddy hanya jika menjalankan di luar Compose. Compose sebaiknya tetap memakai internal port `3100`.

## Batasan

- Baileys bukan WhatsApp Cloud API resmi.
- Nomor dapat terkena batasan atau blokir oleh WhatsApp.
- Free tier Gemini mengikuti kuota dan ketersediaan model provider.
- Satu proses aplikasi tidak cocok untuk jumlah tenant tanpa kapasitas monitoring.
- Multi-instance aktif membutuhkan koordinasi worker tambahan.
- Respons AI tetap dapat salah dan perlu pengawasan pengguna.
- Jangan gunakan proyek untuk spam, impersonasi penipuan, phishing, atau pengiriman massal.
- Untuk produk komersial, tambahkan terms/privacy, consent, retention policy, akun deletion, billing/quota, abuse prevention, rate limit terdistribusi, dan dukungan pengguna.

## Lisensi

MIT. Lihat `LICENSE`.
