# Security, Privacy, and Data Lifecycle

## Trust boundaries

Untrusted input enters through:

- browser APIs;
- webhook-equivalent WhatsApp events;
- email/OTP values;
- Gemini responses;
- user-provided knowledge and persona text.

Every browser body is validated with Zod. SQL values use parameters. Mutating
requests with an `Origin` header are checked against `APP_URL`.

## Authentication

- Passwords are Argon2 hashed.
- Password policy requires 12+ characters and four character classes.
- Sessions use random 256-bit tokens stored in a HttpOnly, SameSite cookie.
- Only SHA-256 session hashes are stored in PostgreSQL.
- Password reset/password change/email change revoke sessions.
- Session rows record user agent, IP, creation, last seen, and expiry.
- Suspended and unverified users cannot authenticate.

Use HTTPS and `COOKIE_SECURE=true` in production.

## Secrets

- Gemini keys are encrypted using AES-256-GCM with `MASTER_ENCRYPTION_KEY`.
- Never log, export, or return plaintext/encrypted Gemini keys.
- Google OAuth and Resend secrets must remain server-only.
- Losing the master key makes tenant Gemini keys unrecoverable.
- Rotating the master key requires decrypting with the old key and re-encrypting
  with the new key before retiring the old value.

## AI data flow

Gemini requests may contain:

- the tenant persona;
- active knowledge documents;
- recent conversation text and roles;
- the latest incoming message.

The application does not send API keys, password hashes, auth cookies, or full
account records to Gemini. Users should still avoid placing secrets or
unnecessary sensitive data in persona, knowledge, or conversations.

## Safe mode limitations

Safe mode is a conservative deterministic guardrail, not content moderation or
a guarantee. It is effective for configured keyword patterns but cannot identify
all sensitive intent, sarcasm, obfuscated language, or unseen domains. Keep human
supervision enabled for high-impact conversations.

## Privacy controls

Tenant options:

- 7, 30, 90, or 365-day message retention;
- delete all message history immediately;
- export stored workspace data;
- permanently delete the tenant account;
- delete/review per-conversation activity.

Deleted account data is removed through database cascades. WhatsApp auth
directories are separately removed from the configured volume.

## Audit data

Audit records contain event/action metadata and must not contain:

- full WhatsApp message bodies;
- Gemini API keys;
- OAuth/password/session tokens;
- decrypted credentials.

Defaults:

| Data | Retention |
| --- | --- |
| Messages | tenant setting, default 30 days |
| Audit events | 365 days |
| Notifications | 90 days |
| Rate-limit events | 30 days |
| AI operations | 365 days |
| Expired login sessions/OTPs | hourly cleanup |

## Web security

- Express disables `x-powered-by`.
- The reverse proxy is trusted for client IP handling.
- CSRF risk is reduced by SameSite cookies plus exact origin validation.
- Super Admin is authorized server-side on every request.
- User-provided avatar MIME/base64 format and size are constrained.
- SSE snapshots never expose encrypted tenant secrets.

## Multi-instance warning

Rate limiting, worker registry, and SSE delivery are process-local. Do not scale
the app horizontally until worker leases, shared Redis state, shared rate limits,
and WhatsApp session coordination are implemented.

## Incident response

1. Capture the `x-request-id` from the failing response.
2. Inspect audit and worker logs without printing message bodies or secrets.
3. Pause AI or suspend the affected workspace if necessary.
4. Rotate exposed Gemini, OAuth, email, database, or master secrets.
5. Restore from an encrypted backup in a clean environment.
6. Revoke sessions after credential-related incidents.
