# Outbound Webhook Delivery

Signed, metadata-only webhook fan-out from Cloud Functions to external HTTPS endpoints.

## Design mandates
- **Zero-Knowledge:** payloads contain only `schemaVersion`, `id`, `type`, `occurredAt`, `subjectHash` (SHA-256 of `agape-webhook-subject::<uid>`), and allowlisted short primitives (`sha256Id`, `receiptCount`, `vectorId`, `mode`, `credentialType`, `status`, `model`, `reason`). Emails, raw UIDs, plaintext, DEKs, recovery codes, and ciphertext are never sent.
- **Zero-Cost:** hard cap of 15 deliveries/minute in-process; every attempt is audited in Firestore `webhookDeliveries`.
- **Server-only secrets:** endpoint signing secrets live in Firestore `webhookEndpoints` and are managed exclusively with the Admin SDK. `firestore.rules` explicitly denies all client access to both collections.

## Events
| Event | Source | Metadata |
|---|---|---|
| `auth.passkey.registered` | `authApi` verify-registration | `mode`, `credentialType` |
| `auth.passkey.verified` | `authApi` verify-login | `mode` |
| `architect.synthesis.completed` | `architectApi` | `receiptCount`, `model` |

## Payload & signature
```json
{
  "schemaVersion": 1,
  "id": "<uuid>",
  "type": "auth.passkey.verified",
  "occurredAt": "2026-12-25T...Z",
  "subjectHash": "<sha256-hex>",
  "metadata": { "mode": "fido2-assertion" },
  "piiIncluded": false
}
```

Header: `X-Agape-Signature: t=<unix-seconds>,v1=<hex(HMAC-SHA256(secret, `${t}.${rawBody}`))>`
Also sent: `X-Agape-Event`, `X-Agape-Delivery-Id`.

Verify with constant-time comparison and a 5-minute replay tolerance (see `verifyWebhookSignature` in `functions/src/webhookDelivery.ts`).

## Admin API (mounted on `authApi`)
Requires `Authorization: Bearer <Firebase ID token>` with server-side `admin === true` claim.

- `GET /api/auth/webhooks` — list endpoints (secrets omitted)
- `POST /api/auth/webhooks` — `{ "url": "https://...", "events": [...], "description": "..." }`; returns `{ id, url, secret, events }` (**secret shown once**)
- `DELETE /api/auth/webhooks/:id` — deactivate endpoint

URL guard (`assertSafeWebhookUrl`): HTTPS only, no embedded credentials, no loopback/private/link-local/metadata hosts.

## Retries
Failed attempts (network/timeout, 429, 5xx) are recorded with `status: "retrying"` and `nextAttemptAt` at +1m, +5m, +15m (max 3 retries), then `failed`. `processWebhookRetries()` is invoked by `autonomousEngineeringSync` every 15 minutes. Other 4xx responses are not retried.

## Tests
`npm test` → `tests/webhook-delivery.test.ts` covers metadata sanitization, PII stripping, HMAC sign/verify/tamper/replay, SSRF URL guard, and retry policy.
