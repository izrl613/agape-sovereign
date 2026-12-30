# Outbound Webhook Delivery

Agape Sovereign can deliver **signed, metadata-only** events to external HTTPS endpoints.

- **Zero-Knowledge:** only event type, timestamp, opaque SHA-256 subject hash, and allowlisted non-PII metadata are sent — never emails, UIDs, plaintext, DEKs, or ciphertext.
- **Signing:** `X-Agape-Signature: t=<unix>,v1=<HMAC-SHA256>` with a per-endpoint secret stored server-side in Firestore (secret returned once at registration).
- **Safety:** HTTPS-only URL validation blocks loopback/private/metadata hosts; 15 deliveries/minute cap; bounded retries (+1m, +5m, +15m); full delivery audit log.

## Events
- `auth.passkey.registered`
- `auth.passkey.verified`
- `architect.synthesis.completed`

## Admin API (`authApi`, requires `admin: true` claim)
- `GET /api/auth/webhooks`
- `POST /api/auth/webhooks` → `{ url, events, description }` returns one-time `secret`
- `DELETE /api/auth/webhooks/:id`

Full contract and verification example: `docs/WEBHOOK_DELIVERY.md`.
