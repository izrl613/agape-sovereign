# Tri-Fold Guest and Passkey Integration Audit

**Status:** Findings and remediation plan  
**Date:** 2026-12-25  
**Baseline:** main  
**Scope:** Anonymous guest persistence and independent passkey entry

## Executive summary

The routed login component exposes three independent entry choices: Google, Passkey, and Anonymous. The surrounding services do not yet fully communicate or enforce that product contract. Two material integration questions require resolution before changing behavior:

1. Anonymous sessions currently participate in the same receipt synchronization path as other authenticated sessions. Firestore owner rules permit an authenticated anonymous UID to access its own user-scoped receipts. Anonymous should therefore not be described as local-only or ephemeral without a more specific persistence policy.
2. Passkey UI/service copy still describes Google-first enrollment and account lookup. This conflicts with the product requirement that Passkey (Register) be an independent entry path.

## Evidence from repository source

### A. Anonymous receipts can be cloud-persisted

In `frontend/context/SovereignContext.tsx`:

- `loginGuest()` calls `signInGuest()` and adopts the Firebase anonymous UID as a user with method `ANON`.
- `syncReceipts()` writes outbox receipts to `users/{user.id}/receipts/{sha256Id}` in Firestore whenever a user exists. The function does not exclude `user.method === 'ANON'`.
- The write marks the record `storage: 'FIRESTORE+LOCAL'`.

In `firestore.rules`:

- `isAuthenticated()` checks only that `request.auth != null`.
- `isOwner(uid)` checks that the authenticated UID matches the path UID.
- The `users/{uid}/receipts/{receiptId}` rule allows owner read/create/update.
- There is no anonymous-user exclusion in that receipt rule.

**Conclusion:** Firebase anonymous authentication creates an authenticated Firebase principal. Based on the inspected client sync path and Firestore rules, anonymous users can have receipts synchronized to cloud storage under their anonymous UID. This is a repository-level finding, not a live production data inspection.

**Required product decision:** choose and document one explicit guest persistence model:
- Local-only guest workspace (disable cloud sync for anonymous sessions and make local retention limits clear); or
- Cloud-persisted guest workspace (retain Firestore sync under anonymous UID and clearly disclose cloud storage, retention, and deletion/upgrade behavior).

Do not label the current anonymous path “ephemeral” or “local-only” until actual behavior matches that promise.

### B. Passkey entry still communicates Google-first dependency

In `frontend/components/TriFoldAuthGateway.tsx`:

- Passkey sign-in calls `loginWithPasskey()` directly.
- Passkey registration calls `registerPasskey(trimmed)` directly.
- The user is asked for an account email during registration.

In `frontend/auth/passkey-service.ts`:

- `PASSKEY_ERRORS.NO_PASSKEY_REGISTERED` tells the user to sign in with Google first.
- `PASSKEY_ERRORS.NO_ACCOUNT_FOUND` tells the user to sign in with Google first, then bind a passkey.

**Conclusion:** the visible tri-fold offers independent passkey entry, but service messaging and account semantics still imply Google-first registration. The exact backend behavior must be verified in the deployed Functions/API implementation before removing those messages or changing account creation.

**Required implementation path:**
1. Confirm whether the production passkey registration endpoint can create a Firebase-backed account without an existing Google account.
2. If it cannot, implement a server-controlled passkey-first account creation path using existing Firebase Admin/Auth infrastructure, without requiring Google federation.
3. Bind the WebAuthn credential only after server-side registration verification and account creation/linking succeeds.
4. Ensure a supplied email is treated as an account identifier, not proof of email ownership.
5. Add tests for passkey-first registration, passkey-only sign-in, unknown credential, duplicate credential, and account collision.

### C. Anonymous-to-passkey upgrade is unresolved

The inspected client code includes anonymous-to-Google linking through `linkGoogleToCurrentUser()`. The inspected evidence does not establish a supported anonymous-to-passkey migration that preserves the anonymous UID, cloud receipts, and vault state.

Before implementing it, specify:
- How the user proves control of the guest session.
- Whether the passkey is registered to the same Firebase UID or a new subject.
- How existing Firestore receipts and local IndexedDB outbox entries are preserved.
- What happens on credential collision or interrupted migration.
- Whether the user can recover the resulting account on another device.

No automatic account merge based on email equality is permitted.

## Recommended acceptance tests

- Anonymous sign-in creates an explicitly anonymous session.
- Anonymous cloud persistence behavior matches the selected policy and UI disclosure.
- If local-only is selected, anonymous receipts are not uploaded by any background or manual sync path.
- If cloud persistence is selected, rules and retention/deletion disclosures explicitly account for anonymous principals.
- Passkey registration can complete without Google sign-in.
- Passkey sign-in works independently for an existing passkey account.
- Unknown passkeys fail without silently redirecting to a Google-required flow.
- Anonymous-to-passkey upgrade either preserves the same subject and data through an atomic, verified process or is clearly unsupported in the UI.
- No email-only account linking or automatic merge occurs.

## Safety and verification boundaries

- Findings are from repository source on main.
- No production Firestore data, live authentication sessions, Firebase rules deployment, or deployed Functions behavior was inspected.
- No Firebase/GCP configuration or production data was changed.
- This document does not select the guest persistence policy on the user's behalf.
