# Tri-Fold Entry Flow Contract — Agape Sovereign

**Status:** Proposed implementation contract  
**Date:** 2026-12-25  
**Route:** /login  
**Live reference:** https://sovereign.nyc/login (owner-confirmed live route; repository inspection is not a live production verification)  
**Baseline:** main

## 1. Product invariant

The login experience is a three-choice entry gateway. It is not a sequential three-factor wizard and must not be redesigned as one.

The three independent entry choices are:

1. **Google** — federated sign-in through Firebase Authentication.
2. **Passkey (Register)** — create a WebAuthn credential for a local-first account. The passkey fold may also expose sign-in for an already registered credential, but registration is a distinct action and must remain clearly labeled.
3. **Anonymous** — enter through Firebase Anonymous Authentication without requiring a Google identity or passkey registration.

Each choice is an independent way to begin a session. A user choosing Google is not thereby required to register a passkey; a user choosing Passkey is not required to first authenticate with Google; a user choosing Anonymous is not required to provide an email or federated identity.

## 2. Repository evidence

The current repository source inspected on main contains:

- frontend/App.tsx maps /login to the LOGIN view and renders TriFoldAuthGateway when signed out.
- frontend/components/TriFoldAuthGateway.tsx defines AuthFold = 'GOOGLE' | 'PASSKEY' | 'ANON' and has separate handlers:
  - loginWithGoogle()
  - registerPasskey(email) and loginWithPasskey()
  - loginGuest()
- frontend/firebase.ts implements Google popup sign-in and Firebase anonymous sign-in. It also contains linkGoogleToCurrentUser(), an existing anonymous-to-Google account-linking path.
- frontend/auth/passkey-service.ts calls the backend WebAuthn API for passkey ceremonies.
- frontend/context/SovereignContext.tsx owns the session, enclave, and gateway methods.
- frontend/auth/gateway-state.ts describes a sequential OAuth → passkey → master-key process and requires OAuth before passkey. That model does not represent the three independent choices exposed by the tri-fold component.
- frontend/components/LoginPage.tsx contains a second, older sequential login experience. The current frontend/App.tsx route renders TriFoldAuthGateway, not this component.

These are repository findings. They do not independently prove that every current source change is deployed at the live domain.

## 3. Entry-path contracts

### 3.1 Google

- Start Firebase Google federated sign-in from the Google fold.
- Treat provider authentication as proof of the Google identity only.
- Do not silently require a passkey ceremony as a second login step.
- Request only the documented provider scopes needed for the feature being used. Drive authorization remains a separate capability from basic sign-in.
- If Google is explicitly linked to an existing anonymous account, preserve the Firebase UID and associated user data through the supported linking flow. If the credential is already attached to another account, do not merge accounts automatically.

### 3.2 Passkey registration

- Registration is an explicit action under the Passkey fold.
- Complete a server-verified WebAuthn registration ceremony with a fresh, one-time challenge, RP ID/origin validation, user-verification policy, and persisted public-key credential metadata.
- Registration must not depend on prior Google authentication.
- The email field currently shown in the UI is an account identifier input, not proof of email ownership. Do not treat it as verification or use matching email as proof that two accounts belong to the same person.
- Successful registration establishes the passkey-backed account/session only after server verification and the required account/enclave initialization succeeds.
- Existing-passkey sign-in is a separate authentication action and must not be confused with registration.

### 3.3 Anonymous

- Start Firebase Anonymous Authentication without requiring email, Google, or passkey enrollment.
- Treat the anonymous Firebase UID as a guest-session subject, not as a verified identity.
- Clearly distinguish temporary/guest access from a durable recoverable account.
- Do not describe the session as local-only if any user data is actually sent to Firebase or other cloud services.
- Preserve guest-owned data when the user explicitly upgrades through a supported account-linking flow. Never silently merge guest data into an unrelated existing account.
- Anonymous-to-passkey upgrade behavior is not established by the inspected UI/service evidence and remains an implementation decision requiring an explicit, tested migration design.

## 4. Shared post-entry security boundary

The three paths may converge after successful authentication into shared application initialization, but they must not be forced through one another's authentication ceremonies.

Keep these concepts separate:

1. Entry choice / authentication method.
2. Firebase or WebAuthn authentication result.
3. Stable internal subject mapping.
4. Session issuance, expiry, and revocation.
5. Vault/enclave initialization and DEK availability.
6. Consent and per-module authorization.

Successful authentication does not automatically mean that a vault key is available or that every module/data operation is authorized. The application must fail closed when a required vault or authorization capability is unavailable, while preserving a valid signed-in state where the product supports a locked-enclave state.

## 5. State model correction

The current sequential state model in frontend/auth/gateway-state.ts is incompatible with the tri-fold entry contract because it:

- Requires OAuth before a passkey assertion.
- Models passkey as a mandatory second stage rather than an independent entry choice.
- Requires both OAuth and passkey before master-key derivation.
- Cannot accurately represent an anonymous-only entry session.

Before wiring more UI to this state model, replace or retire the sequential assumptions. The replacement should model:

- entryMethod: 'GOOGLE' | 'PASSKEY' | 'ANON' | null
- An authentication result appropriate to the selected method.
- An independent vault state, such as UNINITIALIZED | LOCKED | UNLOCKED | RECOVERY_REQUIRED.
- An independent session state, including expiry/revocation.
- Optional linked providers/credentials, which are not required to equal the selected entry method.

Do not make the UI's three folds behave like three required steps.

## 6. Required tests

- Google sign-in succeeds without a passkey being registered.
- Passkey registration and sign-in succeed without Google federation.
- Anonymous sign-in succeeds without an email or passkey.
- Cancellation/failure in one fold does not create a session or alter another fold's state.
- Anonymous session is explicitly marked anonymous and receives no verified-identity privileges.
- Google account linking preserves the anonymous UID/data only when the authenticated Firebase linking operation succeeds.
- A credential already used by another account does not trigger automatic account/data merging.
- Passkey registration rejects invalid origin/RP ID, malformed attestation, expired/replayed challenge, and unverified account-link attempts.
- Authentication success does not imply DEK availability or blanket module authorization.
- Reload/session restoration preserves the actual method and anonymous status without inferring identity from email.
- The routed /login screen remains TriFoldAuthGateway; the legacy LoginPage must not become a second competing entry flow.

## 7. Open implementation decisions

The following require explicit product/security decisions and must not be guessed in code:

- Whether anonymous guest data is only browser-local, cloud-persisted under the anonymous Firebase UID, or both.
- Whether and how an anonymous account may register a passkey and preserve its UID/data.
- Whether a user can attach Google to an existing passkey account, and the proof/merge behavior.
- What the user sees when authentication succeeds but the enclave is locked or recovery is required.
- The exact privileges and retention limits for anonymous sessions.

## 8. Acceptance criteria

- The live /login experience retains exactly three primary entry choices: Google, Passkey (Register), and Anonymous.
- Each path can start independently; no hidden mandatory OAuth→passkey sequence is imposed.
- Backend authentication and vault authorization are separate, testable gates.
- Guest limitations and data persistence are accurately represented to the user.
- No production deployment or Firebase/GCP configuration change is implied by this documentation PR.
