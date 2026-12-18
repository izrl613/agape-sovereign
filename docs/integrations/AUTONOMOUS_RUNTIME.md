# Autonomous Engineering Sync Runtime — Operations

**Project:** `agape-sovereign`  
**App:** https://sovereign.nyc  
**Runtime:** Firebase Cloud Functions, region `us-central1`  
**Firestore database:** `agape-sovereign`  
**Schedule:** every 15 minutes (UTC)  
**Function:** `autonomousEngineeringSync`

## Current implementation status

The scheduled ingestion worker is implemented in `functions/src/engineering-sync.ts` and exported from `functions/src/index.ts`.

It reads metadata from GitHub Issues, Linear issues, Jira project KAN, and an explicitly configured Notion database. It normalizes source IDs, timestamps, status, priority, source links and titles; computes SHA-256 content hashes; and stores idempotent observations in `engineeringSync/{sourceKey}`. Each execution writes a run receipt to `engineeringSyncRuns`.

**This first runtime slice is inbound metadata ingestion only. It is not yet a complete bidirectional writer.** It does not create or update Jira, Linear, Notion or GitHub records from GCP. Outbound writes require a separately authenticated, field-ownership-aware approval/outbox adapter and must not be inferred from a successful inbound poll.

## Provider credentials required

Configure Firebase Functions secrets (never commit values):

- `ENGINEERING_GITHUB_TOKEN`: GitHub fine-grained token restricted to `izrl613/agape-sovereign`, read-only Issues and Metadata for ingestion.
- `ENGINEERING_LINEAR_API_KEY`: Linear API key with read-only access to the Agape Sovereign workspace/team.
- `ENGINEERING_JIRA_BASE_URL`: `https://agape-sovereign.atlassian.net`.
- `ENGINEERING_JIRA_EMAIL`: dedicated integration identity.
- `ENGINEERING_JIRA_API_TOKEN`: Atlassian API token with read-only access to project KAN.
- `ENGINEERING_NOTION_TOKEN`: internal integration token with read access to the selected database.
- `ENGINEERING_NOTION_DATABASE_ID`: explicitly shared Notion database ID. Do not point this at an unrestricted workspace.

Secrets should be provisioned with Firebase CLI `functions:secrets:set` by an authorized project owner, then granted only to this function. Rotate and revoke tokens on staff/integration changes. Prefer short-lived federated credentials where the provider supports them.

## Required Firestore authorization

The runtime uses Admin SDK and the named database `agape-sovereign`. The deployed function service account needs the minimum Firestore data read/write permission (typically `roles/datastore.user`) on project `agape-sovereign`. Do not grant Owner or Editor for this purpose.

The `engineeringSync` and `engineeringSyncRuns` collections are server-managed. Firestore client rules must deny client writes to both. The integration service must never query or traverse `users/{uid}/enclave`, `users/{uid}/receipts`, passkey credential collections or user report storage.

## Autonomy and resilience

- Runs every 15 minutes, sequentially across providers, with one instance to limit cost.
- Uses request timeouts and bounded source page sizes.
- Is idempotent by source-system/project/record ID.
- Records partial provider failures and throws a failed invocation so monitoring can detect them.
- Retries are provided by the scheduled execution platform; persistent failures must be surfaced in Cloud Logging/alerting.
- A separate reconciliation job should compare provider cursors/updated timestamps and detect missed records before enabling high-volume polling.
- Configure Cloud Monitoring alerting on function errors, consecutive failures and execution latency.
- Configure budget alerts and quota monitoring for the project.

## Security and data minimization

Only metadata fields are ingested. Issue descriptions, comments, attachments, raw payloads, customer data and secrets are excluded. Never add free-text bodies to this ingestion path without an explicit reviewed data classification and automated redaction tests.

The current function stores normalized records and hashes, not source credentials. Provider errors are reduced to status codes/provider labels; do not log request headers, tokens or raw response bodies.

SHA-256 is an integrity/deduplication primitive, not encryption, authentication or proof that source content is truthful. Protect the manifest and writes with IAM.

## Bidirectional completion plan

1. **Inbound (implemented, deployment/configuration pending):** provider metadata → Firestore canonical observations.
2. **Approval/outbox (not yet implemented):** approved canonical changes enter a server-only outbox with target system, record ID, field allowlist, source version, actor/approval receipt and idempotency key.
3. **Outbound adapters (not yet implemented):** write only fields owned by the target system, using scoped write credentials. Never auto-edit GitHub main compliance policy; publish through a reviewed PR. Jira/Linear statuses remain owned by their respective systems unless a deliberate change request is approved.
4. **Conflict resolution (not yet implemented):** simultaneous edits create a conflict record and require an owner decision; no blind last-write-wins.
5. **Deletion propagation (not yet implemented):** use tombstones and provider-specific deletion APIs only when policy and retention rules permit.
6. **Wiki/Notion publishing (existing GitHub Wiki automation must be verified):** generated compliance summaries include source commit SHA and last successful sync time; publishing must not rewrite historical evidence.

## Activation checklist

- [ ] Provision all provider secrets using an authorized project owner.
- [ ] Share the intended Notion database with the integration.
- [ ] Grant the runtime service account least-privilege Firestore access.
- [ ] Deploy `autonomousEngineeringSync` and confirm scheduler creation.
- [ ] Verify successful read-only provider requests and Firestore manifest writes.
- [ ] Verify Firestore rules deny client writes to sync collections.
- [ ] Enable Cloud Monitoring alerts and budget notifications.
- [ ] Implement reviewed outbox, outbound provider adapters and conflict queue.
- [ ] Run emulator/security tests proving no user enclave or receipt data is accessed.
- [ ] Only then label the overall system `bidirectional-healthy`.

## Current truthful state

Code is committed. GitHub Actions deployment and compliance checks are in progress at the time of this document update. No claim is made that provider secrets have been provisioned, that scheduled deployment succeeded, or that a successful Firestore write has occurred. The previously observed GCP Firestore write was blocked by `PERMISSION_DENIED`; this must be re-tested after IAM is corrected.
