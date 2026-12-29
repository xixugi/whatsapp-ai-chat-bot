# Architecture and Request Flows

## Components

```text
React + Vite
  |-- Dashboard, inbox, settings, admin
  |-- SSE snapshot subscription
  |-- lazy-loaded page bundles
  v
Express + Bun
  |-- cookie authentication
  |-- Zod request validation
  |-- tenant and admin APIs
  |-- SSE snapshot publisher
  v
TenantWorkerManager
  |-- one TenantWorker per active user
  |-- Baileys WhatsApp socket
  |-- per-JID debounce and queue
  |-- Gemini client
  v
PostgreSQL + tenant WhatsApp auth volume
```

## Tenant isolation

Every private API derives the tenant from the authenticated HttpOnly session.
Tenant SQL always includes `user_id`; chat routes validate JIDs; knowledge,
messages, notifications, schedules, and sessions are isolated by tenant.

WhatsApp auth state is stored at:

```text
WHATSAPP_AUTH_DIR/<user UUID>/
```

Do not run two app instances against the same WhatsApp sessions without worker
leases and shared coordination.

## Dashboard snapshot

`GET /api/bootstrap` and `GET /api/events` both use the server snapshot method.
Snapshots contain:

- public settings, never the encrypted Gemini key;
- WhatsApp runtime status;
- recent conversations;
- privacy-safe audit activity;
- notifications;
- daily AI usage.

SSE sends the initial snapshot, a heartbeat every 25 seconds, and updates when
worker or tenant state changes. The browser keeps the last valid snapshot if an
SSE payload is malformed.

## Incoming WhatsApp message flow

1. Baileys emits `messages.upsert`.
2. The worker normalizes the JID and extracts supported text/captions.
3. Newsletter, unsupported, group-disabled, and JID-denied messages are ignored.
4. The conversation and message are stored.
5. The WhatsApp message ID prevents duplicate processing.
6. Global takeover, conversation mode, review status, schedule, and daily limits
   determine whether AI may reply.
7. Safe mode blocks sensitive topics and creates a review notification.
8. The per-JID debounce resets while the contact sends more text.
9. The per-JID task queue serializes reply work while different chats run in
   parallel.
10. Gemini receives tenant persona, active knowledge, and recent conversation
    context.
11. The response is re-checked for takeover eligibility and then sent.
12. The bot message ID, response, latency, tokens, and audit event are stored.

Owner messages are treated separately. When auto-pause is enabled, a manual
reply changes only that conversation to human mode.

## Reconnect flow

Unexpected close events schedule a reconnect with exponential delay and jitter.
Delays start near three seconds and are capped at five minutes. Connecting a new
socket resets the counter after an open event. Intentional stop/logout and
`loggedOut` events do not reconnect.

Only the currently active socket may schedule a reconnect, preventing an old
connection event from replacing a newer worker state.

## Gemini context

The repository returns recent messages in chronological order. The frontend and
database never receive Gemini response generation internals. The Gemini client:

- maps contact messages to `user`;
- maps owner/AI messages to `model`;
- merges consecutive same-role messages;
- chooses language from the latest contact text;
- can rewrite mixed-language output;
- records prompt/output token metadata when supplied by Gemini.

## Security boundaries

- Browser requests use same-origin HttpOnly cookies.
- Mutating requests with `Origin` must match `APP_URL`.
- Zod validates request bodies and query parameters.
- Sensitive endpoint groups use in-memory rate limiting.
- Super Admin authorization is recalculated for every request.
- Gemini key plaintext exists only during encryption/decryption and provider use.

## Persistence

Core tables:

- users/session/auth: `users`, `login_sessions`, email/password verification;
- tenant state: `tenant_settings`, `whatsapp_accounts`, `conversations`;
- conversation data: `messages`;
- AI: `knowledge_documents`, `ai_operations`;
- operations: `notifications`, `audit_events`, `rate_limit_events`.

See numbered migrations for constraints and indexes.

## Scaling boundary

The current worker manager is process-local. Before multiple app instances:

1. add distributed worker leases;
2. prevent two instances pairing the same WhatsApp tenant;
3. move rate limiting to Redis/shared storage;
4. distribute SSE notifications through Redis/pub-sub;
5. use shared WhatsApp auth storage and lifecycle locking;
6. add affinity or a queue-based worker scheduler.
