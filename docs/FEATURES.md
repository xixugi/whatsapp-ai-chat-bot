# Feature Guide

## Authentication and account

- Register with a unique username and email.
- Verify registration and email changes with six-digit OTP codes.
- Sign in with email/password or optional Google OAuth.
- Reset passwords without revealing whether an email exists.
- Change passwords and revoke all existing sessions.
- Edit display name and choose/upload an avatar.
- List active login sessions with user agent, IP, creation, and last-seen data.
- Revoke one session, export workspace data, or permanently delete an account.

Super Admin accounts cannot self-delete from the user account screen.

## Overview and onboarding

The overview shows WhatsApp status, visible conversations, AI-managed chats,
daily request/token usage, and takeover state. New workspaces receive a checklist:

1. Save a Gemini key.
2. Test the saved Gemini configuration.
3. Connect WhatsApp.
4. Define a persona.
5. Enable BRB/takeover.

## WhatsApp

- Pair a tenant-owned WhatsApp number through a QR code.
- Store cryptographic auth state under an isolated tenant UUID directory.
- Reconnect automatically with exponential backoff and jitter.
- Send no reconnect attempts after intentional stop or logout.
- Process direct chats and optionally groups.
- Ignore newsletters and unapproved JID types.
- Restrict incoming messages to an optional JID allowlist.
- Deduplicate incoming, outgoing, bot, and command events using WhatsApp IDs.

### WhatsApp commands

Messages sent by the owner beginning with `!` control the workspace:

| Command | Effect |
| --- | --- |
| `!brb` | Enable global AI takeover |
| `!back` / `!stop` | Disable global AI takeover |
| `!pause [number-or-jid]` | Pause a conversation |
| `!resume [number-or-jid]` | Resume a conversation when global takeover is enabled |
| `!status [number-or-jid]` | Show global and conversation status |

Duplicate command events are ignored after the WhatsApp message ID is recorded.

## Conversations and manual inbox

- Search by display name or JID.
- Filter by AI/manual and direct/group.
- Sort by recent activity or name.
- Paginate ten conversations at a time.
- Show the latest message preview and timestamp.
- Open the complete recent thread.
- Send a manual reply from the browser.

A manual browser or WhatsApp reply pauses AI for that conversation by default.
This prevents AI and the owner from answering the same contact simultaneously.

## AI configuration

Each tenant configures:

- an encrypted Gemini API key;
- a Gemini model name;
- an additional persona/system prompt;
- an AFK/BRB context explaining why the owner is away;
- conversation context depth;
- debounce delay;
- group behavior;
- human-reply auto-pause behavior;
- JID allowlist.

The connection test uses the saved or currently entered key/model/prompt without
sending a WhatsApp message. Actionable categories include invalid key, quota,
model unavailable, timeout, provider failure, and empty response.

When a contact asks where the owner is, what they are doing, or when they will be
available, AI may use only the configured AFK context. If it is empty, AI is
instructed not to invent a reason or location.

The full configured context is sent to Gemini in valid `user`/`model` order.
Consecutive messages with the same role are combined. The latest contact message
still determines reply language.

## Safe AI review

Safe mode is enabled by default. It detects conservative keyword patterns for:

- payment, transfers, accounts, OTP, and invoices;
- full addresses, home location, access codes, and passwords;
- orders, bookings, agreements, and contracts;
- medical symptoms, medication, dosage, and emergencies;
- complaints, refunds, fraud, and legal escalation.

When matched, the worker:

1. records the contact message;
2. marks the conversation `needs_review`;
3. switches the conversation to human mode;
4. creates an in-app notification;
5. writes audit metadata without exposing the full message.

The owner can open the thread and answer manually.

## Knowledge base

Tenants can create, edit, enable, and delete knowledge documents. Active
documents are included after the system/persona instructions as factual context.
At most 20 documents and 20,000 combined characters are used per AI request.

Do not store API keys, passwords, payment details, identity documents, or other
secrets in knowledge documents.

## Persona playground

The playground tests a draft persona and model configuration without sending
anything to WhatsApp. It uses active knowledge documents and returns:

- the generated reply;
- request latency;
- prompt/output/total token usage.

Playground requests are rate-limited and remain independent of takeover state.

## Automation and limits

### Schedule

Takeover can be restricted to recurring daily windows in an IANA timezone such
as `Asia/Jakarta`. Schedule rows use:

- `day`: Sunday `0` through Saturday `6`;
- `start` and `end`: 24-hour `HH:mm`;
- windows crossing midnight, for example `22:00` to `02:00`.

Global takeover must still be enabled. The schedule adds a second eligibility
condition; it is not an override.

During selected windows, AI may process allowed conversations. Outside those
windows, AI is completely off: no AI reply is sent until the schedule becomes
active again. The schedule is not a static away message and does not change the
AFK context.

### Daily usage

Each tenant can limit:

- maximum AI requests per local calendar day;
- maximum input plus output tokens per local calendar day.

The current usage is shown on the overview. A request is denied when either
limit is reached.

## Notifications and activity

Notifications are shown in the dashboard bell and may optionally use the browser
Notification API. Events currently include:

- WhatsApp disconnected;
- AI reply failure;
- conversation requiring human review.

Settings activity and Super Admin audit trail show privacy-safe operational
events. They are paginated and filterable without displaying stored message
bodies.

## Approval mode and contact rules

The tenant default reply mode can be automatic, manual, or approval. Individual
contacts can inherit that default or override it. Contact rules may also set:

- a contact-specific persona;
- a subset of knowledge documents;
- a minimum interval between AI replies.

Approval mode generates a draft but does not send it. The owner can edit,
approve, and send, or reject it from the overview. Drafts do not appear as
WhatsApp messages until approved.

## AI diagnostics and escalation inbox

Each conversation exposes a privacy-safe reason explaining the latest AI
decision, such as global disabled, manual override, outside schedule, missing
key, token/request limit, reply interval, human review, awaiting approval, or
sent.

The escalation inbox collects events requiring action:

- approval draft;
- AI failure;
- sensitive message review;
- WhatsApp disconnect.

The inbox only shows open items, and resolved items disappear automatically.
WhatsApp disconnect escalations are also marked handled when the connection
returns.

## Web Push

When VAPID keys are configured, the browser may opt in to push notifications.
Subscriptions are stored per tenant and inactive subscriptions are removed when
the push provider reports 404/410. Browser alerts remain optional; in-app
notifications always remain available.

## Privacy and retention

Per tenant, message retention can be 7, 30, 90, or 365 days. Users can delete all
message history at any time without disconnecting WhatsApp. Separate cleanup
policies retain audit events for 365 days, notifications for 90 days, and
rate-limit events for 30 days.

## Super Admin

Super Admin can:

- inspect request, error, memory, uptime, database, worker, and traffic metrics;
- view AI latency and failure counts;
- search/filter and inspect tenant usage;
- pause AI, revoke sessions, suspend, reactivate, or delete users;
- inspect paginated audit history.

Super Admin cannot suspend or delete the currently configured Super Admin
account.
