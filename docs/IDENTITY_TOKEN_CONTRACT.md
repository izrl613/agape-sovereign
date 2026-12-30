# IdentityToken Contract — Agape Sovereign

**Status:** Phase 0 proposal for review  
**Date:** 2026-12-25  
**Repository:** `izrl613/agape-sovereign`  
**Target branch:** `main` (changes proposed on `docs/phase0-identity-token-contract`)

## 1. Purpose

IdentityToken is the authorization context passed between the Gatekeeper, the Agape Sovereign application services, Architect AI, and the 16 Identity Vector Modules (IVMs). It is not a replacement for authentication, a user profile, an encryption key, or a general-purpose bearer credential.

The contract separates five things that must not be conflated:

1. **Subject identity:** the stable internal account identifier.
2. **Authenticators:** passkeys and optional federated identity providers that prove control of an account.
3. **Sessions:** individual, revocable authenticated device sessions.
4. **Authorization grants:** narrowly scoped permission to perform a specific operation on selected data.
5. **Audit identifiers:** integrity/checksum identifiers for event correlation; these do not grant access.

## 2. Existing platform baseline

This project already uses Google Cloud Platform and Firebase. The repository's current configuration identifies the Firebase project as `agape-sovereign`, Firebase Hosting site `agape-sovereign`, Firestore named database `agape-sovereign` in `nam7`, Firebase Storage bucket `agape-sovereign.firebasestorage.app`, and Cloud Functions rewrites in `us-central1`.

This document does not propose replacing or recreating that infrastructure. It proposes a contract implemented within the existing platform, subject to live environment verification.

### Decisions carried forward

- **ADR-002A — Authentication independence: accepted.** Both local-first passkey authentication and optional federated sign-in are supported. A user must be able to use supported core platform functions without linking Google or Apple as an identity provider. A feature that accesses an external account still requires that provider's separate authorization.
- **ADR-002B — Recovery authority: accepted.** Recovery is controlled by the user through user-held recovery material/credentials. Google, Apple, and administrators are not the sole recovery authority.
- **Operating model:** guarded.
- **Infrastructure preference:** minimal.
- **Default branch:** `main`.

## 3. Identity model

### 3.1 Stable subject

Each account has one opaque, randomly generated `subject_id` (recommended UUIDv4 or equivalent CSPRNG-generated identifier). It is stable for the lifetime of the account and is not derived from email, phone number, provider UID, device attributes, or other personal data.

The subject is the canonical internal owner of the user's data. A Firebase Auth UID may be mapped to this subject when cloud-backed services are used. The mapping is server-controlled and must not be inferred from matching email addresses.

### 3.2 Authentication identities

An account may have zero or more verified authenticators:

- WebAuthn passkey credentials, each with an independent credential ID and public-key metadata.
- Optional federated provider identities, such as Google or Apple, linked only after the user proves control of the existing account and the provider identity in the same explicit linking flow.

Do not store passkey private keys. WebAuthn credential public keys and minimal credential metadata may be stored server-side. Provider access/refresh tokens are not IdentityToken fields and must be protected in a separate secret/token store with least-privilege access and explicit revocation behavior.

### 3.3 Devices and sessions

Each device registration and each session is independent:

- One `subject_id` may own multiple device credentials.
- Each successful authentication creates a distinct `session_id`.
- Revoking one credential or session must not delete the subject, other authenticators, or unrelated user data.
- Device labels and telemetry are optional, minimized, and user-visible. Do not rely on MAC addresses or browser fingerprints as proof of identity.

## 4. Token format and validation

### Proposed decision: opaque, short-lived server-validated token

Use an opaque, cryptographically random token reference for client-to-service authorization rather than placing personal or authorization claims in a self-contained token. Store only a one-way digest of the token server-side where feasible. Resolve and validate it on the trusted service boundary.

Reasons:
- Central revocation and session invalidation.
- Less claim leakage through logs, browser storage, URLs, and diagnostics.
- Authorization changes take effect without waiting for a long-lived token to expire.
- A single policy evaluator can check current consent, account state, and module grants.

For trusted service-to-service communication, signed short-lived assertions may be used where operationally required. They must be audience-bound, issuer-bound, purpose-scoped, time-limited, integrity-protected, and independently validated. Do not reuse a client session token as a service credential.

### Required server-side record

| Field | Type | Requirement |
|---|---|---|
| `token_digest` | bytes/string | Required; digest only, never plaintext token |
| `subject_id` | opaque ID | Required |
| `session_id` | opaque ID | Required |
| `issuer` | identifier | Required |
| `audience` | identifier | Required; exact service audience |
| `purpose` | enum/string | Required; one operation class |
| `scopes` | bounded list | Required; least privilege |
| `consent_refs` | bounded list | Required when user data is accessed |
| `issued_at` | timestamp | Required |
| `expires_at` | timestamp | Required; short lifetime |
| `revoked_at` | timestamp/null | Required field |
| `jti` | random ID | Required; unique replay/revocation identifier |
| `schema_version` | integer | Required |

The exact storage collection and TTL are implementation details to confirm against existing schemas and Firestore cost/security constraints. Do not add a new database solely for this contract.

### Client-visible token handle

The client receives only an opaque random token value and the minimum expiry/renewal metadata needed to use it. Never include raw PII, email addresses, OAuth access/refresh tokens, recovery codes, private keys, DEKs, passkey material, or full module payloads.

## 5. Authorization rules

Authentication proves control of an authenticator. It does not automatically authorize every data operation.

Before an operation is allowed, the service must validate:

1. The token digest exists, is unexpired, and is not revoked.
2. The subject and session are active.
3. The issuer and audience match the receiving service.
4. The requested action is within the grant's purpose and scopes.
5. The requested module is enabled for the subject.
6. The required consent is current, specific, and covers the source, fields, purpose, and recipient.
7. The account and relevant credential have not been suspended or revoked.
8. The request is within rate, quota, and abuse controls.

A user consent record is evidence of permission, not a substitute for authorization checks. Architect AI and individual IVM agents must not mint or broaden their own grants.

### Suggested scope vocabulary

Use bounded scopes such as:

- `profile:read:minimal`
- `module:<module-id>:read`
- `module:<module-id>:analyze`
- `module:<module-id>:submit`
- `report:create`
- `report:export`
- `connector:<provider>:access`

Do not use a wildcard scope such as `*` for user data. Grants should be limited to a specific module, action, data selection, and time window.

## 6. Architect AI and IVM delegation

Architect AI is an orchestrator, not an independent authority.

- The user authorizes the task and the selected data.
- A policy service creates a bounded grant for the task.
- Architect AI receives only the minimum context required to coordinate the task.
- Each IVM receives a separate grant limited to its module and operation.
- An IVM cannot call another IVM using its own grant.
- External validation receives only the fields the user selected, with the provider and purpose disclosed before transmission.
- Revocation blocks subsequent operations and invalidates affected delegated grants.
- The model must not be trusted to enforce security policy. Enforcement belongs in deterministic service code and database rules.

## 7. Local-first and cloud-backed operation

Local-first authentication is a supported account mode, not a claim that all data is cloud-synchronized or that the PWA is always fully offline.

- Local-only operations may use a local session bound to the local device and user-held recovery material.
- Cloud-backed operations require a separately established cloud authorization context mapped to the same `subject_id`.
- Offline work is queued locally and synchronized only after the user reconnects and the server revalidates current authorization and consent.
- No cloud AI fallback is implied. The current local Qwen runtime proposal documents a loopback-only inference path and no hosted model fallback; its implementation and integration tests remain separate verification gates.
- External provider synchronization requires connectivity and provider-specific authorization.

The local session must not be accepted by a cloud service unless it is exchanged through an explicit, verified protocol for a cloud-scoped session.

## 8. Account linking

Linking Google or Apple to an existing local-first account requires:

1. An authenticated session for the existing `subject_id`.
2. A fresh proof of control of the provider identity.
3. Explicit user confirmation of the link.
4. A uniqueness check for the provider subject identifier.
5. An audit event recording the link without storing provider secrets in the event.
6. A reversible unlink flow, provided at least one viable authenticator and recovery method remain.

Never merge accounts based solely on equal email addresses. If the provider identity is already attached to another subject, stop and require an explicit account-recovery/merge process.

## 9. Revocation and recovery

### Credential revocation

Revoking a passkey disables that credential only. Other credentials and sessions remain active unless the user chooses to revoke them.

### Session revocation

Revoking a session invalidates its session record and all grants delegated from that session. It does not delete account data or other sessions.

### Account suspension or deletion

Suspension blocks new sessions and operations while preserving data according to the user's retention and recovery policy. Account deletion is a separate, explicit workflow with a data inventory, export option, retention/legal-hold checks, and verifiable deletion outcomes.

### User-controlled recovery

Recovery must not depend solely on a federated provider or administrator. Recovery material must be generated with strong randomness, shown to the user at creation, and never stored in plaintext. The server may store only the minimum verifier/wrapped-key material required by the chosen cryptographic design. Recovery must rotate/re-enroll credentials and revoke compromised credentials and sessions without silently destroying encrypted user data.

The precise recovery-key derivation, wrapping, rotation, and loss scenario behavior must be reconciled with the current v3 local-wrap implementation before code changes. Do not claim that WebAuthn PRF is implemented unless verified in code and tests.

## 10. Audit and SHA256ID

Audit records should capture who (opaque subject), which session, which operation, which module, which policy/consent reference, the outcome, and timestamp. Do not place raw source data or secrets in audit records.

SHA256ID may be used as an integrity/checksum or correlation identifier over a canonical, domain-separated event representation. A hash is not encryption, authentication, authorization, proof that source data is true, or protection against scraping. Avoid deterministic hashes of low-entropy personal values where they could enable guessing or cross-context correlation. Use a keyed construction or random opaque identifier when correlation resistance is required.

## 11. Failure behavior

All authorization paths fail closed:

- Unknown, malformed, expired, replayed, or revoked token: deny.
- Missing, expired, withdrawn, or mismatched consent: deny the data operation.
- Unknown module or scope: deny.
- Policy service unavailable: deny privileged or sensitive operations; do not silently grant access.
- External provider unavailable: report the provider as unavailable; do not fabricate verification.
- Local model unavailable: use only the documented local knowledge fallback; do not send the request to a hosted model.
- Audit write failure for a security-sensitive action: do not report the action as successful.

Responses should be actionable without disclosing whether another user's account or resource exists.

## 12. Acceptance criteria

- [ ] Local-first passkey users can access supported core platform functionality without Google/Apple federation.
- [ ] Federated identities are optional and are linked only after explicit proof of control.
- [ ] One subject can have multiple independent passkeys/devices and sessions.
- [ ] Credential revocation does not delete unrelated data or revoke unrelated credentials by default.
- [ ] Session revocation invalidates grants delegated from that session.
- [ ] Every AI/IVM operation has a bounded purpose, audience, scope, and current consent reference where required.
- [ ] No agent can grant itself additional permissions or broaden another agent's scope.
- [ ] IdentityToken contains no raw PII, provider secrets, recovery secrets, private keys, DEKs, or module payloads.
- [ ] Replay, expiry, audience mismatch, issuer mismatch, scope escalation, consent withdrawal, and revocation are covered by automated tests.
- [ ] Offline local sessions cannot be replayed as cloud authorization without an explicit exchange.
- [ ] Firestore and Storage rules remain deny-by-default and are tested in the Firebase Emulator Suite.
- [ ] Documentation distinguishes repository evidence, live cloud verification, and unverified claims.

## 13. Implementation sequence

1. Inventory current auth endpoints, WebAuthn handlers, Firebase Auth UID mapping, session persistence, consent records, and key-wrap flows.
2. Map current implementation to this contract; identify compatibility constraints and existing data.
3. Define typed schema and migration strategy without changing production data.
4. Implement policy evaluation and opaque session grant lifecycle behind tests.
5. Integrate Architect AI and IVM delegation with explicit scopes.
6. Add account linking, per-device credential/session revocation, and user-controlled recovery tests.
7. Run frontend/function builds, unit tests, Firebase Emulator security tests, dependency/security scans, and targeted negative tests.
8. Validate staging/live configuration read-only before any deployment proposal.
9. Document rollback and operational alerts; only then propose a guarded rollout.

## 14. Open verification items

These are evidence gaps, not assumptions that the feature is absent:

- Confirm actual Firebase Authentication providers enabled in the live project.
- Confirm current custom WebAuthn registration/assertion verification and challenge storage.
- Confirm the current subject-to-Firebase-UID mapping and whether local-only accounts exist in code.
- Confirm session token issuance, storage, expiry, rotation, and revocation behavior.
- Confirm consent schema and enforcement at every connector and IVM boundary.
- Confirm current key-wrap v3 code and its recovery behavior across multiple devices.
- Confirm Firestore and Storage emulator tests cover all nested collections and default-deny behavior.
- Confirm live App Check enforcement, API quotas, and deployed function revisions without modifying them.

## 15. Evidence and status labels

Every implementation claim in the project should be labeled as one of:

- **Verified in repository:** source or test evidence exists on a named branch/commit.
- **Verified in emulator:** reproducible local/emulator test passed.
- **Verified live:** read-only check confirms the deployed GCP/Firebase resource and revision.
- **Implemented, unverified:** code exists but the required test or environment check has not run.
- **Planned:** approved design, not implemented.
- **Blocked:** requires a missing permission, credential, external dependency, or user action.

A passing scheduled compliance workflow is not a substitute for reviewing the actual rules, code, and deployed configuration.

---
