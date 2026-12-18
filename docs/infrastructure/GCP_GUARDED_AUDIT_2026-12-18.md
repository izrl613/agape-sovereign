# Guarded GCP/Firebase Efficiency Audit — 2026-12-18

**Project:** `agape-sovereign`  
**Repository:** `izrl613/agape-sovereign` (`main`)  
**Operating model:** Guarded autonomy  
**Cost posture:** Minimize spend; prefer scale-to-zero and existing free allowances  
**Audit scope:** Repository configuration and connected GitHub state. Live Google Cloud resource/IAM/billing state was not directly accessible during this audit.

## Executive result

Two safe repository-level improvements were committed:

1. `firebase.json` contained nine identical Firebase App Hosting backend entries for the same backend ID and root configuration. The duplicate entries were reduced to one. Commit: `3fa0e20dd94ac914a5dad8a3584e95cc4ea6661a`.
2. The inbound engineering sync requested Linear issue descriptions and Jira description fields even though it did not persist them. Those unused fields were removed from the API requests. Commit: `51476212dc4166dd6df6f3a86c1d5686365f15ec`.

These are repository changes only. Neither commit proves a successful Firebase deployment or a live GCP configuration change.

## Findings

### 1. Firebase project targeting and database

- `.firebaserc` targets project `agape-sovereign`.
- `firebase.json` configures Firestore database `agape-sovereign`, location `nam7`.
- Storage is configured for `agape-sovereign.firebasestorage.app`.
- Hosting and App Hosting are both configured. The App Hosting configuration had nine identical entries; it now has one.
- Authentication configuration in the repository enables anonymous, email/password, and Google sign-in. No provider was disabled because the live product dependency and user impact have not been verified.

### 2. Firestore security boundary

- Rules use a default-deny catch-all.
- User enclave and receipt collections are owner-only; admins are explicitly excluded from enclave/receipt access.
- Passkey credential and challenge collections are server-only.
- No client rule grants access to the engineering sync collections, so those paths fall through to default deny.
- The integration worker uses the Admin SDK, which bypasses Firestore Rules; its service identity therefore needs carefully scoped IAM. Rules alone do not constrain Admin SDK access.

### 3. Engineering sync runtime

- `autonomousEngineeringSync` is exported from Functions and scheduled every 15 minutes in `us-central1`.
- It uses the named Firestore database `agape-sovereign`, one instance, a 120-second timeout, and bounded provider requests.
- It writes metadata observations to `engineeringSync` and run receipts to `engineeringSyncRuns`.
- Provider description fields that were unused have been removed from the Linear and Jira requests.
- The GitHub Issues REST response may still include issue body text at the provider boundary; the worker does not persist it. A future adapter should use a metadata-only GraphQL selection if the token and provider API behavior are validated.
- The worker remains inbound-only. It is not a complete bidirectional integration runtime.

### 4. Deployment and IAM blockers recorded in repository

The deployment workflow and owner setup documentation record these existing blockers:

- The CI service account lacks Firebase Rules administration permission for Firestore/Storage rules deployment (`roles/firebaserules.admin` is documented as the current required grant).
- Functions deployment previously failed while trying to enable Eventarc APIs. The owner setup document records `eventarc.googleapis.com`, `run.googleapis.com`, and `cloudscheduler.googleapis.com` as possible APIs to enable.
- A prior Firestore import attempt authenticated but failed writes with `PERMISSION_DENIED`. The runtime service identity still needs least-privilege Firestore data access, typically `roles/datastore.user`, on the project/database as appropriate.
- Provider secrets for GitHub, Linear, Jira, and Notion are not verified as provisioned. The source code declares Firebase Functions secrets, but repository code cannot prove the values or IAM bindings exist.

Prefer an owner-enabled list of required APIs over granting broad Service Usage Admin solely for deployment. Do not grant Owner/Editor to the runtime service identity.

### 5. Historical status report requires live revalidation

The uploaded implementation report dated 2026-07-19 records five Cloud Run services as READY, a named Firestore database, logging/trace/profiler/error reporting, and budget guardrails. These are historical assertions, not live December 2026 verification. They must be rechecked in the GCP project before relying on them.

The report also identifies potential cost drivers: SMS authentication, anonymous sign-in abuse, repeated App Hosting builds, Artifact Registry image accumulation, duplicate Firestore usage, and storage egress. No billing export or live billing data was available in this audit, so no current cost attribution is asserted.

## Safe next actions

1. Owner verifies the current service inventory, enabled APIs, budgets, and billing export in project `agape-sovereign`.
2. Owner enables only required APIs and grants the deployment identity the narrow roles needed for the intended deployment path.
3. Provision provider credentials as Firebase Functions secrets; never place values in GitHub files, Firestore, or chat.
4. Confirm the exact runtime service account and grant minimum Firestore data access; confirm it cannot access user enclave/receipt collections by code review and tests.
5. Run Functions build, emulator/rules tests, then deploy the scheduled function and verify Scheduler creation plus a successful metadata-only Firestore manifest.
6. Add low-cost alerting for repeated function failures, latency, budget thresholds, and unusual provider/API volume.
7. Implement outbound adapters only behind a server-side approval/outbox, field ownership checks, idempotency keys, retries, and conflict review. Human approval remains required for production/security policy changes and GitHub main policy changes.

## Not changed intentionally

- No authentication providers were disabled.
- No Firestore databases, collections, indexes, or user data were deleted or migrated.
- No IAM roles or service accounts were modified.
- No billing budgets, quotas, or paid APIs were changed.
- No production deployment was triggered manually.
- No provider credentials or secret values were created or requested.

## Access and verification blockers

The connected GitHub integration can inspect and modify repository files. No direct Google Cloud/Firebase administration connector was available in this session. The registered Desktop Commander devices were offline, so there was no authenticated local `gcloud` or Firebase CLI session to inspect. As a result, live GCP inventory, IAM bindings, Secret Manager versions, billing budgets, Cloud Run settings, Artifact Registry lifecycle policies, and deployed scheduler/function state remain **unverified**.

## Acceptance status

- [x] Repository configuration audited.
- [x] Duplicate App Hosting configuration removed.
- [x] Unused Linear/Jira description requests removed.
- [x] Zero-knowledge Firestore rules reviewed at repository level.
- [ ] Live GCP inventory and IAM verified.
- [ ] Required provider secrets provisioned.
- [ ] Scheduled function build/deploy verified.
- [ ] Firestore sync write tested successfully.
- [ ] Monitoring/budget alerts verified.
- [ ] Outbound adapters and approval/conflict workflow implemented.
- [ ] Full bidirectional round-trip test passed.

**Overall status: guarded-audit-in-progress. Not production-verified and not bidirectional-healthy.**
