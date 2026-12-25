# Phase 1 — Authentication, Recovery, and Session Security Gap Assessment

**Status:** Verified repository findings; remediation plan only  
**Assessment date:** 2026-12-25  
**Baseline:** `main` at assessment time  
**Scope:** WebAuthn/passkey, account/session establishment, recovery, encryption-key handling, device authorization  
**Change class:** Documentation only; no production or application code modified

## Executive determination

**Phase 1 exit criteria are not met. Do not represent the current passkey or zero-knowledge flows as production-verified.**

The current repository contains two distinct security implementations: a TypeScript WebCrypto envelope prototype and a Python security package. They are not yet demonstrated to form one coherent authentication and key lifecycle. The TypeScript path has a mock federated login and an explicitly in-memory enclave attachment; the Python path includes a passkey method that returns authenticated without verifying the signature. This assessment records direct source evidence and required fixes.

## Findings

### P1-01 — Python passkey authentication returns success without verifying the assertion

**Severity:** Critical  
**Evidence:** `agents/security/passkey_webauthn_integration.py`, `SecurityEnhancedPasskeyManager.authenticate_with_passkey`.

After checking an in-memory credential and matching user/device metadata, the method contains a comment that signature verification is not implemented and returns `True` with `authenticated: True`. The supplied `signature` and `authenticator_data` are not cryptographically verified in this method.

**Required remediation**
- Remove the success path until real WebAuthn verification is integrated.
- Verify challenge, origin, RP ID hash, credential ID, signature, user-presence/user-verification flags, and signature counter policy using a maintained WebAuthn server library.
- Persist challenges server-side with short expiry, one-time consumption, and binding to the initiating account/session.
- Add negative tests for empty, altered, replayed, expired, wrong-origin, wrong-RP-ID, wrong-credential, and wrong-user assertions.
- Fail closed on verifier errors.

### P1-02 — TypeScript passkey verification accepts any non-null browser assertion

**Severity:** Critical  
**Evidence:** `src/services/passkeyService.ts`, `verifyPasskey`.

The method generates its own client-side challenge, calls `navigator.credentials.get`, and returns `assertion !== null`. A browser assertion proves the authenticator produced a response locally; it does not prove to the server that the response is valid. The file itself describes the implementation as a simplified hardware-binding flow.

**Required remediation**
- Replace this method as an authentication authority with server-issued options and server-side assertion verification.
- Do not trust client-generated challenges, client booleans, or user-supplied credential identifiers as proof.
- Keep browser APIs responsible for ceremony UX only; server verifier decides authentication success.

### P1-03 — Python registration/authentication challenge generation is not a complete WebAuthn ceremony

**Severity:** Critical  
**Evidence:** `agents/security/passkey_api_endpoints.py`, `/register-options` and `/authentication-options`.

The registration endpoint derives a challenge from a SHA256ID and timestamp and labels it as a production placeholder. The request body supplies `email` and `user_id`; these values alone do not authenticate the caller. The current flow does not establish a complete, server-persisted, one-time WebAuthn ceremony.

**Required remediation**
- Use cryptographically random challenge bytes from a CSPRNG.
- Persist challenge state server-side with expiry, ceremony type, expected origin/RP ID, account binding, and single-use consumption.
- Require an already authenticated/authorized account context for passkey registration and credential management.
- Never accept caller-provided `user_id` as the authorization boundary.

### P1-04 — MAC address/device fingerprinting is used as an authentication prerequisite

**Severity:** High  
**Evidence:** `agents/security/mac_validation_center.py`, `validate_device`, and Python passkey flows.

The device validator depends on retrieving a MAC address through local OS subprocess calls. A browser PWA cannot reliably obtain the user's MAC address, and network MAC addresses are not a cryptographic authenticator or portable identity. The validator marks a new device as requiring authorization but still returns `True`; callers may treat that boolean as approval. The `authorize_device` method also returns `True` when the supplied MAC does not match the current fingerprint.

**Required remediation**
- Remove MAC address and hardware fingerprint from authentication/authorization decisions.
- Use WebAuthn credential possession and server-verified assertions; optionally retain a user-visible device label and last-used metadata.
- Model new-device approval as an explicit policy workflow, not a boolean side effect.
- Make unknown/pending device states fail closed for operations that require approval.

### P1-05 — TypeScript AuthService does not yet establish real federated identity or persistent enclave state

**Severity:** Critical  
**Evidence:** `src/services/authService.ts`.

`loginFederated` creates a random `user_` ID and marks the session authenticated with a comment explicitly saying Firebase Auth is mocked. The enclave is held in memory and defaults to `null`; the source comments say persistence is not wired yet. The unlock path can set `isAuthenticated` and update method/timestamp without a DEK when no enclave is attached.

**Required remediation**
- Integrate the actual Firebase Authentication SDK and verify provider ID tokens on trusted server boundaries.
- Do not mark a session authenticated based only on a locally generated random ID.
- Define separate states for identity-provider authentication, local vault unlock, and cloud authorization.
- Persist only the encrypted envelope and wrapped-key metadata; load it through an authenticated owner-scoped service.
- Ensure a no-enclave state cannot be mistaken for an unlocked/usable vault.

### P1-06 — Passkey secret is currently a caller-supplied string, not a verified authenticator-derived key

**Severity:** Critical  
**Evidence:** `src/services/passkeyService.ts`, `getDerivedWrappingSecret`.

The method returns a deterministic string containing the user ID and a fixed constant. This is predictable and must never wrap a real user's DEK. The `AuthService.unlockWithPasskey` path accepts an arbitrary string as its secret and derives a wrapping key from it.

**Required remediation**
- Remove deterministic wrapping-secret derivation.
- Bind DEK unwrapping to a vetted passkey-supported cryptographic protocol (for example, WebAuthn PRF where supported) or a deliberately designed user-held recovery secret; document fallback and device portability.
- A successful WebAuthn login alone must not be assumed to provide a reusable encryption secret.
- Ensure secrets are never logged, serialized, or stored in plaintext.

### P1-07 — Client-side pepper is hardcoded and is not a server secret

**Severity:** High  
**Evidence:** `src/services/envelopeService.ts`, `createInitialProfile` and `updateProfileData`.

The constant `SOVEREIGN_PEPPER` is embedded in browser-importable TypeScript. Any bundled client secret can be extracted; it cannot serve as a server-side pepper. The integrity hash also should not be confused with authenticated encryption or authorization.

**Required remediation**
- Remove the hardcoded pepper claim. If a keyed integrity construction is actually needed, keep the key server-side and use a suitable MAC; otherwise rely on AEAD authentication for ciphertext integrity and use public hashes only for non-secret content addressing where appropriate.
- Avoid placing plaintext PII in server-side integrity computations if that violates the zero-knowledge boundary.
- Document the threat model and exactly what the hash proves.

### P1-08 — Recovery code generation has a modulo-bias issue and no lifecycle controls shown

**Severity:** High  
**Evidence:** `src/lib/recovery.ts`.

The generator maps random 32-bit values into a 62-character alphabet using modulo. This introduces modulo bias. The utility validates only length and allowed characters; it does not establish one-time use, rotation, revocation, secure display, rate limits, or recovery event auditing.

**Required remediation**
- Use rejection sampling or a standard cryptographic recovery-code generator with unbiased entropy.
- Define entropy in bits accurately; a 20-character string from a 62-character alphabet is approximately 119 bits before modulo bias.
- Show the code once, require user acknowledgment/secure storage, never store plaintext, and implement verifier/rate-limit/rotation/revocation controls.
- Add lost-device, compromised-device, lost-recovery-code, and multi-device recovery tests.

### P1-09 — Python encryption singleton has ephemeral default master key

**Severity:** Critical  
**Evidence:** `agents/security/aes_gcm_sha256_encryption.py`, `AESGCMSHA256Encryptor.__init__`.

When no master key is supplied, the class generates a random in-memory key and explicitly warns it will be lost on restart. Several Python passkey operations call encryption with `password=None`, selecting this master key path. Encrypted records produced this way cannot reliably be decrypted after process restart.

**Required remediation**
- Do not use the Python global singleton for persistent user data until a durable, threat-model-compatible key lifecycle exists.
- Prefer user-controlled envelope keys for zero-knowledge user data; do not silently replace them with a server master key/KMS key.
- If service-owned secrets are needed, store them in Secret Manager/KMS with documented access boundaries, rotation, and recovery.
- Add restart/persistence and wrong-key tests.

### P1-10 — WebCrypto key wrapping has no demonstrated integration with actual passkey credentials

**Severity:** High  
**Evidence:** `src/lib/encryption.ts`, `src/services/envelopeService.ts`, `src/services/passkeyService.ts`.

The envelope service correctly separates wrapped DEK records conceptually, but the passkey wrapping input is a string passed into PBKDF2, not a cryptographic secret derived from a verified passkey. PBKDF2 is configured for 100,000 iterations and uses extractable wrapping keys/DEKs in parts of the flow. The code does not yet demonstrate a secure passkey-to-DEK binding or cross-device lifecycle.

**Required remediation**
- Specify and implement a reviewed key hierarchy: random DEK; authenticated wrapping; user-controlled recovery; per-authenticator/device wrapping strategy; versioned metadata; rotation and migration.
- Review extractability, zeroization limits in JavaScript runtimes, KDF parameters, and WebCrypto compatibility.
- Add cross-device enrollment, recovery, rotation, restart, and tamper tests.

## Architecture reconciliation

The following are separate concepts and must remain separate in code and UI:

1. Firebase/provider authentication: establishes account identity.
2. WebAuthn assertion verification: proves control of a registered authenticator.
3. Local vault unlock: obtains a cryptographic capability to decrypt user data.
4. Cloud session: authorizes a specific server-side operation.
5. Module consent and delegated grants: authorize Architect AI/IVM access to selected data.

A successful step in one layer must not imply success in the others. The user-approved ADR-002A and ADR-002B remain in force: passkey-first access with optional federation, and user-controlled recovery.

## Remediation order

1. **Containment:** Disable or isolate Python passkey endpoints/methods that can return success without verification. Do not expose them as production authentication.
2. **Choose one authoritative WebAuthn server implementation:** use maintained WebAuthn library and server-side challenge store; retire duplicate prototype paths after migration mapping.
3. **Integrate Firebase Auth:** replace mocked federated login and bind provider identity to a stable internal subject through verified server logic.
4. **Design the vault key hierarchy:** passkey-compatible unlock and independent user recovery; remove deterministic secrets and client-side peppers.
5. **Session/authorization contract:** implement server-issued opaque sessions and revocation; bind delegated Architect AI/IVM grants to subject, session, scope, consent, and expiry.
6. **Recovery lifecycle:** unbiased code generation, one-time display, rotation, rate limits, recovery audit, and compromised credential revocation.
7. **Tests:** WebAuthn negative cases, cross-user isolation, replay, expiry, revocation, KDF/wrapping tamper, multi-device recovery, process restart, Firestore emulator rules, and no-secret/no-PII logging.
8. **Staging validation:** run build, unit, emulator, integration, and security tests. Do not deploy until all critical tests pass and live configuration is separately verified.

## Required test matrix

| Area | Required negative/positive cases |
|---|---|
| WebAuthn registration | valid ceremony; wrong origin/RP; malformed attestation; expired/replayed challenge; unauthorized registration |
| WebAuthn authentication | valid assertion; wrong signature; altered authenticator data; wrong credential/user; expired/replayed challenge |
| Device/session | multiple devices; revoke one credential; revoke one session; no cross-session grant leakage |
| Firebase identity | invalid/expired provider token; account linking with proof of both identities; duplicate provider subject |
| Vault | valid passkey unlock; invalid secret; valid recovery; invalid recovery; tampered wrapped DEK/ciphertext; restart |
| Authorization | wrong audience/scope/module; missing/withdrawn consent; expired/revoked grant; AI agent scope escalation |
| Privacy | no plaintext PII, provider secrets, recovery secrets, or key material in logs/audit records |

## Evidence limitations

- This is a same-context source inspection of files on GitHub `main`, not an independent penetration test.
- No code was changed by this assessment.
- No test suite, build, Firebase Emulator, or live GCP/Firebase configuration check was run in this step.
- The August 22, 2026 audit is historical evidence; the findings above are independently grounded in the current source files inspected on this date.
- Repository source does not prove what is currently deployed. Live environment verification remains a separate gate.

## Phase 1 exit gate

Phase 1 is complete only when all Critical findings are remediated, High findings have accepted mitigations, automated tests prove fail-closed behavior, and staging verification passes. Until then, no UI or documentation should claim production-grade passkey authentication, user-controlled recovery, or zero-knowledge guarantees as fully verified.
