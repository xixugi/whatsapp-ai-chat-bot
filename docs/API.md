# API Reference

## Conventions

- Base URL is the application origin.
- Private endpoints require the `whatsapp_ai_session` HttpOnly cookie.
- JSON requests use `Content-Type: application/json`.
- Mutating browser requests with an `Origin` must match `APP_URL`.
- Errors use `{ "error": "message" }`; some validation errors also include
  `issues`.
- Server errors may include `requestId`, while the response header
  `x-request-id` is available on normal responses.
- `429` responses include `Retry-After`.
- JID path values must be URL-encoded and match a supported WhatsApp suffix.

## Authentication

| Method | Path | Access | Body / query | Success |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | `{ email, password, displayName }` | `202` verification required |
| GET | `/api/auth/username-available` | Public | `?username=` | `{ available }` |
| GET | `/api/auth/email-available` | Public | `?email=` | `{ available }` |
| POST | `/api/auth/login` | Public | `{ email, password }` | `{ user }` and session cookie |
| POST | `/api/auth/verify-email` | Public | `{ email, code }` | `{ user }` and session cookie |
| POST | `/api/auth/resend-verification` | Public | `{ email }` | `202 { sent: true }` |
| POST | `/api/auth/forgot-password` | Public | `{ email }` | generic `202` response |
| POST | `/api/auth/reset-password` | Public | `{ email, code, password }` | `204`, sessions revoked |
| POST | `/api/auth/logout` | Public/session | none | `204` |
| GET | `/api/auth/me` | Private | none | `{ user }` |
| GET | `/api/auth/google` | Public | none | redirect to Google |
| GET | `/api/auth/google/callback` | Public | `?code=&state=` | redirect to `/dashboard` |

## Snapshot and realtime

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/bootstrap` | Initial dashboard snapshot |
| GET | `/api/events` | SSE stream containing snapshots and heartbeat comments |

Snapshot shape:

```json
{
  "settings": {},
  "runtime": {},
  "conversations": [],
  "activity": [],
  "notifications": [],
  "usage": { "requests": 0, "tokens": 0 }
}
```

`settings.geminiKeyConfigured` is boolean; the encrypted key is never returned.

## WhatsApp and takeover

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| POST | `/api/whatsapp/pair` | `{}` | starts worker and returns snapshot |
| POST | `/api/whatsapp/disconnect` | `{}` | deletes auth state and returns snapshot |
| POST | `/api/takeover` | `{ "enabled": true }` | changes all conversation modes |
| POST | `/api/chats/:jid` | `{ "enabled": true }` | pauses/resumes one conversation |

## Conversations

### Search

`GET /api/conversations`

Query:

- `q`: up to 120 characters;
- `mode`: `all | ai | human`;
- `kind`: `all | direct | group`;
- `sort`: `recent | name`;
- `page`: positive integer;
- `pageSize`: 5–50.

Response:

```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "pageSize": 10
}
```

### Thread and manual reply

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| GET | `/api/conversations/:jid/messages` | none | `{ items: [...] }`, newest 100 in chronological order |
| POST | `/api/conversations/:jid/messages` | `{ "text": "..." }` | sends WhatsApp message and returns snapshot |

Manual reply length is limited to 4,000 characters and automatically pauses the
conversation.

## AI and settings

`PUT /api/settings` accepts any strict subset of:

```json
{
  "geminiApiKey": "AIza...",
  "geminiModel": "model-name",
  "systemPrompt": "...",
  "awayContext": "Sedang bekerja sampai pukul 17.00",
  "autoPauseOnHumanReply": true,
  "allowGroups": false,
  "messageDebounceMs": 1500,
  "maxContextMessages": 12,
  "messageRetentionDays": 30,
  "allowedJids": [],
  "safeModeEnabled": true,
  "timezone": "Asia/Jakarta",
  "scheduleEnabled": false,
  "schedule": [
    { "day": 1, "start": "08:00", "end": "17:00" }
  ],
  "dailyAiRequestsLimit": 500,
  "dailyAiTokensLimit": 500000
}
```

| Method | Path | Purpose |
| --- | --- | --- |
| DELETE | `/api/settings/api-key` | remove key and tested status |
| POST | `/api/settings/gemini-test` | test model/key/prompt; returns `latencyMs` and `savedConfiguration` |
| POST | `/api/playground` | generate a WhatsApp-free test reply and usage |
| GET/PUT | `/api/knowledge` | list/create/update knowledge documents |
| DELETE | `/api/knowledge/:id` | delete a knowledge document |
| PUT | `/api/conversations/:jid/rule` | set contact reply mode, persona, knowledge, and frequency |
| GET | `/api/conversations/:jid/diagnostic` | inspect privacy-safe AI eligibility reason |
| GET | `/api/ai-drafts` | list pending approval drafts |
| POST | `/api/ai-drafts/:id/resolve` | approve/edit/send or reject a draft |

Playground body:

```json
{
  "message": "Jam buka sampai kapan?",
  "geminiApiKey": "optional current unsaved key",
  "geminiModel": "model-name",
  "systemPrompt": "..."
}
```

## Privacy and account data

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| DELETE | `/api/privacy/message-history` | none | deletes all stored tenant messages |
| GET | `/api/account/export` | none | downloadable JSON export |
| DELETE | `/api/account` | `{ "confirm": true }` | deletes current non-admin account |
| PUT | `/api/account/profile` | profile fields | `{ user }` |
| PUT | `/api/account/password` | `{ currentPassword, newPassword }` | `204` |
| POST | `/api/account/email-change` | `{ email }` | pending email and OTP |
| POST | `/api/account/email-change/confirm` | `{ code }` | `204`, sessions revoked |
| GET | `/api/account/sessions` | none | `{ items }` |
| DELETE | `/api/account/sessions/:id` | none | `204` |

## Notifications

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/notifications` | `{ items }`, newest 100 |
| POST | `/api/notifications/:id/read` | marks read and returns `204` |
| GET | `/api/escalations` | list open escalation inbox items |
| POST | `/api/escalations/:id/resolve` | mark handled or ignored |
| GET | `/api/push/key` | return Web Push availability and public key |
| POST | `/api/push/subscribe` | save a browser PushSubscription |
| DELETE | `/api/push/subscribe` | remove a browser subscription |

## Super Admin

| Method | Path | Body / query |
| --- | --- | --- |
| GET | `/api/admin/overview` | users, overview metrics, traffic, audit events |
| POST | `/api/admin/users/:userId/action` | `{ "action": "suspend" | "activate" | "pause-ai" | "revoke-sessions" }` |
| DELETE | `/api/admin/users/:userId` | permanently deletes target |

The configured Super Admin cannot suspend or delete itself. Super Admin access
must be checked by the backend; frontend visibility is not authorization.

## Health

`GET /health` performs a database query and returns:

```json
{
  "ok": true,
  "service": "whatsapp-ai-chat-bot"
}
```

Health requests are excluded from normal request counters.

## Rate limits

Limits are process-local and keyed by authenticated user or IP:

| Group | Limit |
| --- | --- |
| Login/OTP paths | 10 / 15 minutes |
| WhatsApp pair/disconnect | 12 / 15 minutes |
| Settings/Gemini test | 30 / 15 minutes |
| Privacy/account export/delete | 10 / 15 minutes |
| Conversations/admin users | 120 / minute |
| Knowledge/playground | 60 / 15 minutes |

Multi-instance deployments must replace this with shared Redis-backed limiting.
