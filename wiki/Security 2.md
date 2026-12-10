# Security

## Security Status

**✅ Hardened December 10, 2026**: Production-readiness pass completed. Lint, TypeScript, 22 automated security tests, and both frontend/functions builds pass.

### Security Hardening Achievements
1. **AES-256-GCM Envelope Encryption (`frontend/services/sha256Vault.ts`)**: DEKs are wrapped by a per-device AES-GCM key generated once in the browser plus a 120-bit recovery code. Legacy v1 wraps remain readable. The old shared public-constant passkey key has been retired for new wraps.
2. **Signed Session Cookies Only**: `__session` ceremony state is read exclusively from signed cookies; unsigned attacker-supplied cookies are ignored.
3. **Passkey Registration Guardrails**: Unauthenticated callers may only create a brand-new account. Existing accounts require a matching Bearer token; anonymous sessions are rejected; `verify-registration` never trusts a client-supplied `userId`.
4. **Verified Admin Claims**: Admin status comes only from top-level Firebase custom-token `admin` claims. Hard-coded email allowlists and unverified passkey session restore were removed.
5. **CSRF (`csrf-csrf` v3)**: Double-submit tokens, Origin allowlist, and SameSite=Strict cookies; token issuance fails closed with a logged 500.
6. **Local-First AI & In-Memory PDF Compilation**: Offline inference via Ollama/LMStudio; client-side RAM compilation using `jsPDF` preventing any outbound transmission of unencrypted PII.
7. **Rate-Limiter & Free-Tier Guard (`frontend/services/quotaGuard.ts`)**: Hard-capped 15 RPM protection ensuring $0.00 cloud operational cost.

### Firestore Isolation Restored (2026-12-10)

A refactor briefly reduced `firestore.rules` to `allow read, write: if request.auth != null`, which — combined with anonymous auth — exposed every collection to any visitor. The full least-privilege ruleset was restored: owner-only reads/writes for `users/{uid}` receipts and `enclave`, server-only `passkey_challenges` and `passkeyCredentials`, and an explicit default-deny catch-all. See `docs/security/INTEGRITY-REVIEW-2026-12-10.md`.

> **Residual gap:** passkey wraps are device-held, not yet WebAuthn-PRF-bound, and production should set a stable `PASSKEY_COOKIE_SIGNING_KEY` in Secret Manager. See `docs/SOVEREIGN_AUTOMATION.md`.

---

## Security Model

agape.sovereign is built on a **zero-knowledge, privacy-first** security architecture. No user data is ever exposed to administrators or third parties beyond what is strictly required.

---

## Core Principles

### Zero-Knowledge Architecture
- User scan data is encrypted before storage
- Admin accounts cannot access user-specific DIFF results
- Encryption keys are derived from user credentials
- AES-256-GCM encryption applied at the Firestore document level

### Authentication Layers
| Layer | Technology | Strength |
|-------|-----------|---------|
| Primary Login | Google OAuth 2.0 / Apple ID | Federated identity |
| Device Binding | WebAuthn / FIDO2 Passkey | Hardware-bound |
| Request Attestation | Firebase App Check | Abuse prevention |
| Session Integrity | Firebase Auth tokens | Short-lived JWTs |

### Data Isolation
- Each user's data is isolated via Firestore security rules
- `firestore.rules` enforces user-scoped read/write access
- Storage access controlled via `storage.rules`
- No cross-user data access possible at the security rules level

---

## Firestore Security Rules

User data is strictly isolated:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Users can only access their own documents
    match /users/{userId} {
      allow read, write: if request.auth.uid == userId;
    }
    match /diff_scans/{scanId} {
      allow read, write: if request.auth.uid == resource.data.userId;
    }
    match /diff_reports/{reportId} {
      allow read: if request.auth.uid == resource.data.userId;
    }
  }
}
```

---

## Compliance Certifications

| Standard | Status | Notes |
|---------|--------|-------|
| **ECRA 2026** | In Progress | Pending security audit fixes |
| **GDPR** | Partially Implemented | Rights implemented, audit pending |
| **CCPA** | Partially Implemented | Rights implemented, audit pending |

### GDPR Rights Implemented
- **Right to Access** — Users can export all their data
- **Right to Deletion** — Account deletion removes all Firestore + Storage data
- **Data Minimization** — Only data required for DIFF analysis is collected
- **Consent** — Explicit opt-in for each scan type

---

## Reporting Vulnerabilities

To report a security vulnerability:

1. **Do not** open a public GitHub issue
2. Email: `idin@agape.nyc` with subject `[SECURITY] agape-sovereign`
3. Include: description, reproduction steps, potential impact
4. Expected response time: within 48 hours

---

## Supported Versions

| Version | Security Updates | Status |
|---------|-----------------|--------|
| 2.0.x | ✅ Supported | Production |
| 1.0.x | ❌ End of Life | Deprecated |
| < 1.0 | ❌ End of Life | Unsupported |

---

## Audit Trail

All security-relevant events are logged to the immutable `/audit_logs` Firestore collection:

- Authentication events (login, passkey binding, MFA)
- DIFF scan initiation and completion
- Report generation and access
- Admin portal access
- Data deletion requests

---

*Report vulnerabilities to idin@agape.nyc. Do not disclose publicly before a fix is available.*
