# WhatsApp AI Takeover

Asisten AI untuk nomor WhatsApp pribadi dengan model human-first takeover:

- defaultnya AI **mati**;
- saat kamu ketik `!brb`, AI dapat mengambil alih seluruh percakapan yang diizinkan;
- saat kamu membalas satu chat secara manual, hanya chat itu yang otomatis kembali ke mode manual;
- ketik `!back` untuk menghentikan seluruh AI;
- pause/resume dapat dikontrol lewat dashboard lokal.

Ini bukan chatbot publik yang selalu menjawab. AI hanya berperan sebagai asisten saat pemilik sedang pergi.

## Stack

- Bun
- TypeScript
- Baileys (koneksi WhatsApp Web)
- Gemini Developer API (cloud, memiliki free-tier dan kuota)
- Express + WebSocket untuk dashboard
- File JSON lokal untuk state dan riwayat singkat

> Baileys bukan API resmi WhatsApp. Nomor dapat terkena batasan atau diblokir. Gunakan nomor yang diizinkan dan pertahankan perilaku pengiriman yang wajar.

## Persiapan

1. Pasang Bun 1.2 atau lebih baru.
2. Buat API key Gemini dari Google AI Studio. Free tier tidak memakai server lokal, tetapi tetap tunduk pada kuota Google dan tidak dijamin tanpa biaya selamanya.
3. Salin konfigurasi:

```powershell
Copy-Item .env.example .env
```

4. Isi `GEMINI_API_KEY` dan ganti `ADMIN_TOKEN` dengan token panjang acak.
5. Pasang dependency dan jalankan validasi:

```powershell
bun install
bun run typecheck
bun test
```

## Menjalankan

```powershell
bun run dev
```

Terminal akan menampilkan QR WhatsApp. Buka dashboard di `http://127.0.0.1:3100`, lalu tempel `ADMIN_TOKEN`.

Untuk produksi lokal:

```powershell
bun run build
bun run start
```

## Command dari WhatsApp

Kirim command dari fitur **Message yourself / chat pribadi** di perangkat WhatsApp yang terpasang. Mengirim command di chat kontak akan membuat command terlihat oleh kontak tersebut.

- `!brb` — aktifkan AI takeover global.
- `!back` atau `!stop` — hentikan seluruh AI dan kembali manual.
- `!pause` — pause AI untuk chat saat ini.
- `!pause 6281234567890` — pause chat tertentu.
- `!resume` — lanjutkan AI untuk chat saat ini, jika BRB global aktif.
- `!status` — tampilkan status takeover.

Jika `AUTO_PAUSE_ON_HUMAN_REPLY=true`, setiap balasan yang kamu tulis sendiri akan langsung men-pause AI untuk chat tersebut.

## Keamanan dan batasan

Secara default dashboard hanya bind ke `127.0.0.1`, grup tidak diizinkan, dan AI tidak aktif. Jangan membuka dashboard langsung ke internet tanpa autentikasi tambahan dan HTTPS.

Gunakan `AI_ALLOWED_JIDS` untuk membatasi AI hanya ke nomor tertentu. Jangan commit `.env`, folder `auth`, atau `data`.

Gemini menerima teks percakapan dan JID kontak. Gunakan prompt tambahan di `AI_SYSTEM_PROMPT` untuk aturan khusus, dan jangan memasukkan rahasia ke prompt karena prompt dikirim ke layanan cloud.

Persona bawaan menyesuaikan bahasa, dialek, singkatan, panjang pesan, dan tingkat kesantunan pengirim. Percakapan santai Indonesia maupun Jawa akan ditanggapi dengan gaya yang setara, dengan karakter laki-laki muda 20-an yang hangat dan komunikatif. AI tidak perlu menyebut dirinya bot tanpa ditanya, tetapi tetap wajib jujur apabila lawan bicara menanyakan identitasnya.
