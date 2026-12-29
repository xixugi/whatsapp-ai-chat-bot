# Deployment and Operations

## Local setup

```bash
bun install
cp .env.example .env
bun run dev
```

Required local services:

- PostgreSQL 14+;
- a valid `DATABASE_URL`;
- a 64-hex-character `MASTER_ENCRYPTION_KEY`.

Useful commands:

```bash
bun run typecheck
bun test
bun run build
bun run dev:server
bun run dev:web
```

## Production deploy

Configure:

```dotenv
DOMAIN=wabot.example.com
APP_URL=https://wabot.example.com
POSTGRES_PASSWORD=<random>
MASTER_ENCRYPTION_KEY=<64-hex>
COOKIE_SECURE=true
VAPID_SUBJECT=mailto:ops@example.com
VAPID_PUBLIC_KEY=<web-push-public-key>
VAPID_PRIVATE_KEY=<web-push-private-key>
```

## Web Push

Generate Web Push keys with:

```bash
bunx web-push generate-vapid-keys
```

VAPID is optional. Without it, in-app notifications continue to work while
browser push remains unavailable.

`VAPID_SUBJECT` identifies the operator responsible for push delivery. Use a
real contact address or an HTTPS application URL:

```dotenv
VAPID_SUBJECT=mailto:admin@example.com
```

or:

```dotenv
VAPID_SUBJECT=https://wabot.example.com
```

It does not need to match `EMAIL_FROM`. Do not put a display name or raw email
without the `mailto:` prefix in this variable.

After setting the values, recreate the application container:

```bash
docker compose up -d --force-recreate app
```

Verify push by opening the dashboard over HTTPS, allowing browser notifications,
and selecting the notification enable action. Trigger a review, AI failure, or
WhatsApp disconnect. The subscription is stored per user in
`push_subscriptions`; a provider response of `404` or `410` removes the expired
subscription automatically.

Deploy:

```bash
docker compose up -d --build
docker compose ps
curl https://wabot.example.com/health
docker compose logs app --tail=100
```

Caddy owns ports 80/443 and automatically obtains certificates. The app is bound
to the container network/loopback-facing host port.

## Migrations

At startup, `src/database.ts` runs every `migrations/*.sql` file in filename order
inside one transaction. Add future changes as new numbered migrations; do not
rewrite deployed migration files.

For a large database, test the migration against a restored production copy and
measure lock duration before deploy.

## Backup

Run:

```bash
bash scripts/backup.sh
```

The helper writes:

- `wa-bot.dump`: custom-format PostgreSQL dump;
- `whatsapp-auth.tar.gz`: tenant Baileys auth files;
- `metadata.txt`.

Copy the resulting directory to encrypted off-host storage. Store `.env`,
especially `MASTER_ENCRYPTION_KEY`, separately in a secret manager.

Example nightly cron:

```cron
0 3 * * * cd /opt/whatsapp-ai-chat-bot && bash scripts/backup.sh >> /var/log/wabot-backup.log 2>&1
```

## Restore

```bash
bash scripts/restore.sh backups/<timestamp>
```

The script requires explicit confirmation, stops the app, restores PostgreSQL,
replaces WhatsApp auth volume contents, and starts the app.

After restore:

```bash
curl https://wabot.example.com/health
docker compose ps
docker compose logs app --tail=100
```

Test restore into a non-production environment at regular intervals.

## Monitoring checklist

Watch:

- `/health` response;
- worker reconnect and disconnect events;
- AI request latency and failure counts;
- Gemini `429`, quota, model, and key errors;
- PostgreSQL connections and storage growth;
- WhatsApp auth volume;
- `messages`, `audit_events`, `ai_operations`, and notification size;
- RSS memory per container and active worker count;
- API 5xx and rate-limit events.

Use `x-request-id` to connect browser failures to server logs.

## Cleanup

Hourly cleanup removes:

- messages past tenant retention;
- conversations that have no messages and are past retention;
- expired sessions and OTP rows;
- AI operations older than 365 days;
- audit events older than 365 days;
- notifications older than 90 days;
- rate-limit events older than 30 days.

## Scaling

Initial deployments target one app instance. A 2 GB VPS is a starting point;
each WhatsApp worker and AI workload consumes additional memory/CPU.

Before horizontally scaling:

- add distributed worker ownership/leases;
- coordinate WhatsApp pairing;
- move session/rate-limit state to shared storage as needed;
- use Redis/pub-sub for SSE fanout;
- store or mount WhatsApp auth on shared durable storage safely;
- establish queue and retry backpressure.

For tens of millions of messages, partition `messages` and `ai_operations` by
month, retain indexes for tenant/conversation lookup, and archive/detach old
partitions instead of running large cross-table deletes.

## Troubleshooting

### App cannot start

Check PostgreSQL URL, 64-character encryption key, `APP_URL`, migrations, and
Google/Resend configuration only if those features are enabled.

### QR does not appear

Check auth-directory permissions, app logs, `/api/events`, and reverse-proxy
buffering/timeouts.

### Gemini does not reply

Run **Test connection**, check key/model/quota, global takeover, schedule,
per-chat mode/review status, daily request/token limits, JID allowlist, and
WhatsApp connection status.

### Manual reply did not pause AI

Verify `autoPauseOnHumanReply`, inspect the conversation mode, and ensure the
event has a unique WhatsApp message ID.
