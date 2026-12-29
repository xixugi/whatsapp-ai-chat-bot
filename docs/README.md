# Documentation

Choose a guide by task:

| Guide | Use it for |
| --- | --- |
| [Features](FEATURES.md) | Learning every user-facing and admin function |
| [Architecture](ARCHITECTURE.md) | Understanding services, data flow, workers, SSE, and AI processing |
| [API](API.md) | Integrating with or testing every HTTP endpoint |
| [Security](SECURITY.md) | Reviewing authentication, secrets, privacy, safe mode, and retention |
| [Operations](OPERATIONS.md) | Installing, deploying, backing up, restoring, monitoring, and scaling |
| [i18n](I18N.md) | Adding English localization keys |
| [i18n Indonesia](I18N.id.md) | Panduan lokalisasi bahasa Indonesia |

## Terms

- **Tenant/user/workspace:** one account and its isolated settings and data.
- **Takeover/BRB:** global opt-in that allows AI to handle approved chats.
- **Manual override:** a per-conversation state that stops AI replies.
- **Safe mode:** a conservative rule that pauses sensitive topics for human review.
- **Knowledge document:** tenant-owned factual context included in AI prompts.
- **Worker:** one WhatsApp Baileys connection associated with one tenant.

## Source of truth

Runtime validation is implemented in `src/saas-server.ts`; persistence is in
`src/tenant-repository.ts`; WhatsApp and AI processing is in
`src/tenant-worker.ts`; and database contracts are defined by numbered files in
`migrations/`. If documentation and implementation disagree, implementation and
the latest migration are authoritative.
