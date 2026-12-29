# WhatsApp AI Chat Bot

[![Sponsor](https://img.shields.io/badge/Sponsor-GitHub_Sponsors-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/xixugi)
[![Donate](https://img.shields.io/badge/Donate-Support_This_Project-ff6b35?logo=heart&logoColor=white)](https://github.com/sponsors/xixugi)
[![Open Source](https://img.shields.io/badge/Open_Source-MIT_License-2ea44f?logo=opensourceinitiative&logoColor=white)](https://github.com/xixugi/whatsapp-ai-chat-bot)
[![Source Code](https://img.shields.io/badge/Source_Code-GitHub-181717?logo=github&logoColor=white)](https://github.com/xixugi/whatsapp-ai-chat-bot)

A multi-tenant WhatsApp AI takeover application with a human-first workflow.
Users control when AI replies, while each account keeps its own WhatsApp
session, conversations, settings, encrypted Gemini key, and takeover state.

This is an **open-source MIT-licensed project**. View, fork, and contribute to
the source code at
[github.com/xixugi/whatsapp-ai-chat-bot](https://github.com/xixugi/whatsapp-ai-chat-bot).

## Documentation

- [Feature guide](docs/FEATURES.md)
- [Architecture and request flows](docs/ARCHITECTURE.md)
- [Complete API reference](docs/API.md)
- [Security, privacy, and data lifecycle](docs/SECURITY.md)
- [Deployment, backup, and operations](docs/OPERATIONS.md)
- [Documentation index](docs/README.md)
- [English i18n guide](docs/I18N.md)
- [Indonesian i18n guide](docs/I18N.id.md)

## Support the project

If this project helps you, consider supporting its development:

- [Sponsor on GitHub](https://github.com/sponsors/xixugi)
- [Make a donation](https://github.com/sponsors/xixugi)

Support helps fund maintenance, security improvements, testing, and new
features.

README is the quick-start overview. The detailed behavior, API contracts,
security boundaries, and operational procedures live in the guides above.

## Features

- Email/password and Google OAuth authentication
- Email verification and password-reset OTP
- Unique username/email validation
- Strong password requirements
- Editable account profile with upload or free original avatar pack
- Email-change verification and password update with session revocation
- Login-session listing and per-session revocation
- English and Indonesian UI; English is the default
- Per-user WhatsApp QR pairing and persistent Baileys sessions
- Global BRB mode and per-conversation AI pause/resume
- Manual replies automatically pause the related conversation
- Search, filter, sort, and paginate contacts and groups
- Workspace activity log for AI replies, failures, and WhatsApp connectivity
- Per-user Gemini model, API key, and persona
- Safe mode for payment, address, health, commitment, and complaint topics
- Tenant knowledge base, persona playground, and manual conversation inbox
- Browser notification center and operational alert events
- Timezone-aware takeover schedules and daily request/token limits
- Configurable 7, 30, 90, or 365-day message retention
- Manual message-history deletion from workspace Settings
- Super Admin dashboard with user, activity, traffic, and server metrics
- Suspend, activate, revoke sessions, pause AI, and permanently delete users
- Dark Obsidian Pulse design using DaisyUI and Tailwind
- Plus Jakarta Sans, JetBrains Mono, and Lucide icons

## Stack

| Layer | Technology |
| --- | --- |
| Runtime | Bun 1.4+ |
| Backend | TypeScript + Express |
| Frontend | Vite + React |
| UI | DaisyUI 5 + Tailwind CSS 4 |
| Database | PostgreSQL 17 |
| WhatsApp | `@whiskeysockets/baileys` |
| AI | Gemini Developer API, BYOK |
| Realtime | Server-Sent Events |
| Containers | Docker Compose |
| Password hashing | Argon2 |
| Secret encryption | AES-256-GCM |
| Validation | Zod |

## Architecture

```text
Browser
  |
  | HTTPS + HttpOnly session
  v
Caddy/Nginx
  |
  v
Bun + Express
  |-- Authentication and SaaS API
  |-- Per-tenant SSE
  |-- Tenant worker manager
  |    `-- One Baileys worker per connected user
  |-- PostgreSQL
  `-- Gemini API, BYOK per tenant
```

WhatsApp cryptographic sessions are stored under isolated user UUID
directories. Metadata, conversations, settings, and audit events are stored in
PostgreSQL.

Message bodies are removed automatically according to each tenant's retention
setting. Empty expired conversations and expired login/OTP records are also
cleaned up hourly. Users can delete all stored message history at any time
without disconnecting WhatsApp or resetting their other settings.

## Requirements

### Local

- Bun `1.2+`
- PostgreSQL `14+`

### Production

- Linux VPS with at least 2 GB RAM for an initial deployment
- Docker Engine and Docker Compose
- A domain with DNS pointing to the VPS
- Open ports 80 and 443
- Persistent storage

## Local development

```bash
bun install
cp .env.example .env
bun run dev
```

The frontend is available at `http://127.0.0.1:5173` and proxies `/api` to
`127.0.0.1:3100`.

Run each process separately when needed:

```bash
bun run dev:server
bun run dev:web
```

## Configuration

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection URL |
| `APP_URL` | Yes | Public application URL |
| `MASTER_ENCRYPTION_KEY` | Yes | 32-byte hex key for tenant secrets |
| `POSTGRES_PASSWORD` | Compose | PostgreSQL password |
| `COOKIE_SECURE` | Production | Enable secure cookies |
| `SESSION_DAYS` | No | Session lifetime, default 14 days |
| `SUPER_ADMIN_EMAIL` | No | Email allowed to access Super Admin |
| `RESEND_API_KEY` | Email auth | Resend key for OTP email |
| `EMAIL_FROM` | Email auth | Verified sender identity |
| `EMAIL_OTP_MINUTES` | No | OTP lifetime, default 10 minutes |
| `GOOGLE_CLIENT_ID` | Google login | OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google login | OAuth client secret |
| `GOOGLE_REDIRECT_URI` | Google login | Backend OAuth callback |
| `WHATSAPP_AUTH_DIR` | No | Per-tenant WhatsApp auth root |
| `VAPID_PUBLIC_KEY` | Web Push | Public Web Push subscription key |
| `VAPID_PRIVATE_KEY` | Web Push | Private Web Push server key |
| `VAPID_SUBJECT` | Web Push | Contact email or HTTPS URL |

Generate the encryption key:

```bash
openssl rand -hex 32
```

Do not commit `.env`, API keys, OAuth secrets, or the master encryption key.
Web Push setup and verification are documented in the
[operations guide](docs/OPERATIONS.md#web-push).

## Authentication

### Email/password

- Username and email are unique and checked case-insensitively.
- Passwords require at least 12 characters, uppercase, lowercase, number, and
  symbol.
- Registration sends a six-digit email verification code.
- A login session is created only after verification.
- Forgot-password sends a six-digit reset code.
- A successful password reset revokes all existing sessions.
- OTPs expire, have attempt limits, and use resend throttling.
- Passwords are hashed with Argon2.

### Google OAuth

1. Create a Google Cloud project.
2. Configure the OAuth consent screen.
3. Add `openid`, `email`, and `profile` scopes.
4. Add test users while the app remains in Testing mode.
5. Create an OAuth Client ID with application type **Web application**.
6. Add the authorized origin:

```text
https://wabot.example.com
```

7. Add the authorized redirect URI:

```text
https://wabot.example.com/api/auth/google/callback
```

8. Set:

```dotenv
APP_URL=https://wabot.example.com
GOOGLE_CLIENT_ID=<client-id>
GOOGLE_CLIENT_SECRET=<client-secret>
GOOGLE_REDIRECT_URI=https://wabot.example.com/api/auth/google/callback
```

9. Recreate the app:

```bash
docker compose up -d --force-recreate app
```

Never expose `GOOGLE_CLIENT_SECRET` to the frontend.

### Super Admin

Set `SUPER_ADMIN_EMAIL` to the administrator email. Backend authorization is
checked on every admin request and cannot be granted from the UI.

Super Admin can:

- view server, database, memory, request, error, worker, and traffic metrics;
- search and filter users;
- suspend or reactivate users;
- pause AI and revoke sessions;
- permanently delete accounts;
- inspect activity audit history.

A Super Admin cannot suspend or delete its own account.

## User flow

1. Register or sign in.
2. Verify the email when required.
3. Save a Gemini API key in Settings.
4. Show and scan the WhatsApp QR code.
5. Enable BRB mode.
6. AI processes allowed incoming conversations.
7. A manual reply pauses only that conversation.
8. Pause all takeover when returning.

## Internationalization

The application supports English (`en`) and Indonesian (`id`).

- English is the default for first-time visitors.
- The `ID / EN` toggle is available on auth and dashboard screens.
- Preference is stored in `localStorage` under `wabot-language`.
- The `<html lang>` attribute updates with the active language.

Developer guides:

- [English i18n guide](docs/I18N.md)
- [Indonesian i18n guide](docs/I18N.id.md)

## AI configuration

Default model:

```text
gemini-3.5-flash-lite
```

The dashboard includes a direct Google AI Studio API-key link, key setup steps,
model guidance, and a reusable persona template.

Do not put passwords, tokens, hidden user data, or sensitive actions in the
persona. The latest message language determines the reply language.

## API

See the [complete API reference](docs/API.md) for request shapes, access rules,
response behavior, rate limits, and endpoint examples.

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

## Database

Migration files in `migrations/*.sql` run automatically in filename order.

Tables include:

- `users`
- `login_sessions`
- `email_verifications`
- `password_resets`
- `tenant_settings`
- `whatsapp_accounts`
- `conversations`
- `messages`
- `audit_events`

Add future production schema changes as new numbered migration files.

## Security

- Use HTTPS and set `COOKIE_SECURE=true` in production.
- Never commit `.env`.
- Restrict database and `whatsapp-auth` access.
- Encrypt backups.
- Keep audit metadata free of message bodies and API keys.
- Do not expose encrypted keys in API snapshots.
- Rotate any OAuth/email/API secret shared in chat, screenshots, or source control.

`MASTER_ENCRYPTION_KEY` protects tenant AI keys. Losing it makes stored keys
unreadable. Rotation requires decrypting with the old key and re-encrypting
before retiring it.

Operational audit events are retained for 365 days, notifications for 90 days,
and rate-limit events for 30 days. High-volume deployments should partition
`messages` and `ai_operations` by month before they reach tens of millions of
rows; retention deletes can then detach and archive old partitions without
locking current traffic.

## VPS deployment

Point the domain to the VPS:

```text
wa.example.com -> VPS IP
```

Clone and configure:

```bash
git clone <repository-url>
cd whatsapp-ai-chat-bot
cp .env.example .env
```

Minimum production values:

```dotenv
DOMAIN=wa.example.com
APP_URL=https://wa.example.com
POSTGRES_PASSWORD=<random-database-password>
MASTER_ENCRYPTION_KEY=<64-hex>
COOKIE_SECURE=true
```

Run:

```bash
docker compose up -d --build
docker compose ps
docker compose logs app --tail=100
curl https://wa.example.com/health
```

Caddy automatically requests and renews TLS when DNS and ports 80/443 are
configured correctly.

## Backup and recovery

Back up:

1. PostgreSQL volume
2. WhatsApp auth volume
3. `.env`, especially `MASTER_ENCRYPTION_KEY`
4. Reverse-proxy configuration

Database dump:

```bash
docker compose exec -T postgres \
  pg_dump -U wa_bot -d wa_bot > backup.sql
```

Database restore:

```bash
docker compose exec -T postgres \
  psql -U wa_bot -d wa_bot < backup.sql
```

Store encrypted backups separately from encryption keys.

Automated local backup helpers are also available:

```bash
bash scripts/backup.sh
bash scripts/restore.sh backups/<timestamp>
```

Example nightly cron entry:

```cron
0 3 * * * cd /opt/whatsapp-ai-chat-bot && bash scripts/backup.sh >> /var/log/wabot-backup.log 2>&1
```

The backup includes a compressed PostgreSQL dump and the WhatsApp auth volume.
Keep `.env` and `MASTER_ENCRYPTION_KEY` in an encrypted secret manager because
tenant API keys cannot be decrypted with a different master key.

Test restore into a non-production environment regularly. In production, run
the backup from cron or an external scheduler and copy `backups/` to encrypted,
off-host storage before applying the configured retention.

## Operations

Logs:

```bash
docker compose logs -f app
```

Database health:

```bash
docker compose exec postgres pg_isready -U wa_bot -d wa_bot
```

Monitor RAM per worker, active worker count, auth volume size, message-table
growth, Gemini 429 responses, reconnect activity, and disk usage.

The admin dashboard exposes AI latency and failure counts. API responses include
`x-request-id`; forward that request ID when investigating 5xx errors. Database,
Gemini, and WhatsApp errors are rate-limited and remain visible in audit activity.

## Scaling

The current architecture targets one active app container. Before multiple
instances, add worker leases, a distributed registry, Redis/pub-sub for SSE,
queues, shared auth-state storage, affinity, and distributed tenant limits.

Without coordination, two instances can open the same WhatsApp session.

## Testing and build

```bash
bun test
bun run typecheck
bun run build
```

Build output:

- `dist/client`: Vite frontend
- `dist/index.js`: Bun backend

## Troubleshooting

### Backend will not start

Check:

- valid PostgreSQL URL
- exact 64-character encryption key
- absolute `APP_URL`
- valid Google redirect URI

### PostgreSQL connection refused

- Use `postgres` as the database host inside Compose.
- Use `127.0.0.1` for direct host development.
- Verify credentials and database availability.

### QR does not appear

- Select **Show QR**.
- Inspect app logs.
- Ensure `WHATSAPP_AUTH_DIR` is writable.
- Ensure `/api/events` is not blocked by the reverse proxy.

### Google OAuth fails

- Match the redirect URI exactly.
- Use HTTPS in production.
- Check consent-screen mode and test users.
- Check cookie and reverse-proxy settings.

### Gemini does not reply

Check the key, model availability, quota, global takeover, per-chat manual
state, JID allowlist, and that the message is not a newsletter.

## Limitations

- Baileys is not the official WhatsApp Cloud API.
- WhatsApp may restrict or block phone numbers.
- Gemini quotas and model availability apply.
- Conversation context needed for replies is sent to the configured Gemini provider.
- AI responses can be wrong and require supervision.
- Do not use the project for spam, impersonation, phishing, or mass messaging.

## License

MIT. See `LICENSE`.
