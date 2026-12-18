# Bidirectional Integration and Compliance Data Plane

**Application:** https://sovereign.nyc  
**Firebase / Google Cloud project:** `agape-sovereign`  
**Firestore database:** `agape-sovereign` (named database)  
**Repository:** https://github.com/izrl613/agape-sovereign (`main`)  
**Historical reporting baseline:** 2025-12-15

## Objective

Provide a low-cost, auditable, bidirectional synchronization layer between the Agape Sovereign Firebase/GCP project and the engineering knowledge systems used by the project: GitHub (source and Wiki), Notion (knowledge base), Jira (delivery tracking), and Linear (engineering planning).

"Bidirectional" means supported records can be read from each source, normalized into a canonical integration envelope, reconciled, and written back to authorized destinations. It does not mean unrestricted replication or that every provider exposes every field in both directions.

## Canonical ownership

| Data class | Authoritative owner | Replication policy |
|---|---|---|
| Source code, PRs, releases, workflows | GitHub repository | Links and derived engineering metadata may flow outward |
| Compliance roadmap and control evidence | GitHub `docs/compliance` | Publish a synchronized read-only summary to Wiki and Notion |
| Delivery issues and milestones | Originating tracker (GitHub/Jira/Linear) | Preserve origin ID; reconcile mapped fields, never overwrite unowned fields |
| Operational runtime/configuration status | Firebase/GCP | Export sanitized status and audit metadata only |
| Knowledge notes and decisions | Notion or explicitly identified source | Promote approved decisions to GitHub docs; preserve page provenance |
| Customer identity and verification payloads | User's zero-knowledge enclave | NEVER replicate to GitHub, Jira, Linear, Notion, logs, analytics or project-level Firestore |

## Canonical envelope

Every synchronized record must carry:
- `schemaVersion`
- `sourceSystem`, `sourceProject`, `sourceId`, `sourceUrl`
- `recordType`, `title`, `summary`
- `createdAtSource`, `updatedAtSource`, `effectiveDate`
- `status`, `priority`, `labels`, `milestone`
- `contentHash` (SHA-256 of canonical normalized content)
- `syncVersion`, `importedAt`, `lastSyncedAt`
- `fieldOwnership`, `mappingVersion`, `syncDirection`
- `conflictState`, `provenance`

Idempotency key: `sourceSystem:sourceProject:sourceId`. Preserve original source timestamps. Never backdate destination records or replace an upstream timestamp with an import timestamp.

## Data flow

1. **GCP/Firebase → integration layer:** scheduled or event-triggered Cloud Functions read only approved operational collections and configuration metadata. Emit a sanitized envelope and audit receipt.
2. **GitHub → integration layer:** GitHub Actions and repository webhooks ingest commits, PRs, issues, releases, workflow conclusions and compliance documents.
3. **Jira/Linear/Notion → integration layer:** use their authenticated APIs/connectors to read approved project metadata, issue state, milestone state and approved knowledge pages. Provider adapters must use scoped OAuth/API tokens stored in Secret Manager or GitHub Actions secrets, never in source.
4. **Reconcile:** normalize fields, calculate canonical content hashes, compare last-seen source versions and field ownership. If both sides changed the same owned field since the last sync, create a conflict record; do not silently choose a winner.
5. **Write back:** only mapped, explicitly allowed fields are written to each destination. GitHub remains the canonical home for compliance policy and versioned roadmap; GitHub Wiki and Notion receive generated/published summaries. Jira and Linear remain owners of their respective issue state.
6. **Audit:** store sync manifests, source IDs, hashes, timestamps, result codes and redacted error classes in Firestore. Never store OAuth tokens, secrets, personal identity data or raw provider payloads in the manifest.

## Conflict policy

- GitHub main owns versioned policy documents and implementation specs.
- Jira owns Jira issue status, assignee and sprint fields.
- Linear owns Linear issue status, assignee, cycle and project milestone fields.
- Notion owns knowledge notes until explicitly promoted to a reviewed GitHub PR.
- GCP owns runtime facts (deploy revision, service health, ruleset/config revision, audit event metadata).
- Derived dashboards are read-only views.
- Conflicting edits to a field with no single owner go to a review queue with before/after hashes and source links.

## Zero-knowledge and privacy boundary

Allowed: project names/IDs, issue and milestone metadata, public repository links, control IDs, sanitized CI status, deployment revision, configuration version, content hashes, sync receipts, aggregate counts.

Prohibited: customer PII, raw identity scans, encrypted identity vectors/ciphertext, DEKs/KEKs, passkeys, recovery material, access tokens, OAuth refresh tokens, raw third-party verification payloads, customer PDFs, private support content and unredacted logs.

The Firestore operational collection must be separate from `users/{uid}/enclave`, `users/{uid}/receipts`, and all user-owned records. Service accounts must have least-privilege access to the operational namespace only. Firestore rules must deny client writes to server-managed sync collections; Cloud Functions/Admin SDK writes are separately IAM-controlled.

## Low-cost implementation

Prefer existing included/free allowances and event-driven execution:
- GitHub Actions: push/dispatch/webhook-driven jobs; avoid frequent polling.
- Firebase Cloud Functions: event-driven triggers; avoid always-on compute.
- Firestore: compact manifests and metadata; avoid storing duplicate full documents.
- Cloud Scheduler: one low-frequency reconciliation run only if event delivery cannot close gaps; watch free quotas and billing thresholds.
- Secret Manager: store provider credentials; do not place them in Firestore or repo.
- Use provider free tiers and APIs; no paid integration platform or continuously running sync worker by default.

Provider free quotas, API limits, and pricing can change. Enable budget alerts and usage monitoring before expanding sync volume.

## Deployment and operational prerequisites

The current repository's one-way GCP import workflow authenticated successfully but Firestore writes failed with `PERMISSION_DENIED`. No records were written by that attempt.

Before enabling writes:
1. Identify the exact GitHub Actions service account from the workflow credential secret without printing or exposing its key.
2. Grant the minimum Firestore data-write role (typically `roles/datastore.user`) on project `agape-sovereign`, scoped per organizational policy; prefer Workload Identity Federation over long-lived JSON keys.
3. Confirm named database `agape-sovereign` exists and the target collection is operational metadata only.
4. Deploy/enable the Functions adapter with least-privilege IAM and App Check/authentication for any callable/admin endpoints.
5. Configure provider credentials using GitHub Actions secrets or Secret Manager.
6. Run a dry-run, inspect the manifest and diff, then explicitly enable writes.
7. Verify idempotency, retries, dead-letter handling, conflict queue, deletion propagation and audit receipts.
8. Re-run Firestore emulator tests proving user enclave/receipt data cannot be read or written by the integration agent.

## Status vocabulary

`not-configured`, `configured`, `connected`, `read-tested`, `write-tested`, `syncing`, `healthy`, `degraded`, `blocked-permission`, `disabled`.

A credential existing is not proof of connectivity. A successful authentication is not proof of Firestore authorization. Mark a connector `healthy` only after a successful read and write test with a verified sync manifest.

## Acceptance gates

- [ ] Canonical schema and field ownership versioned in GitHub.
- [ ] GitHub ↔ GCP metadata sync read/write tested.
- [ ] GCP → GitHub status and Wiki publication tested.
- [ ] Jira and Linear adapters read/write only their owned fields.
- [ ] Notion approved knowledge sync and promotion workflow tested.
- [ ] Conflicts produce review items, not last-write-wins overwrites.
- [ ] Duplicate replay is idempotent.
- [ ] Deletion/withdrawal propagates where provider APIs support it.
- [ ] User-owned encrypted data and secrets are excluded by automated tests.
- [ ] Budget/usage alerts and provider quota monitoring enabled.
- [ ] Wiki and Notion roadmap show source revision and last successful sync.

## Current verified status

- Firebase project and named Firestore database are identified as `agape-sovereign` in `firebase.json`.
- Firestore rules use default-deny and separate user enclave/receipt namespaces.
- GitHub repository `main` is the source for versioned code and compliance policy.
- Existing GitHub Wiki automation publishes from repository docs when the Wiki is initialized.
- Notion roadmap page exists and is the current connected knowledge page.
- Jira KAN and Linear AGA workspaces have been identified and roadmap work items created.
- GCP import authentication succeeded, but Firestore write permission failed. The integration is therefore NOT healthy and no successful GCP sync is claimed.
- Direct GCP IAM/API administration is not available through the connected tools in this session; the IAM grant and deployment must be completed through the configured project owner/service account path.

## Related references

- [Compliance roadmap](../compliance/RETROSPECTIVE_ROADMAP_2025-12-15.md)
- [Compliance implementation roadmap](../compliance/ROADMAP.md)
- [GitHub repository](https://github.com/izrl613/agape-sovereign)
- [GitHub Wiki](https://github.com/izrl613/agape-sovereign/wiki)
- [Firebase Console](https://console.firebase.google.com/project/agape-sovereign/overview)
- [Google Cloud Console](https://console.cloud.google.com/home/dashboard?project=agape-sovereign)
- [Notion compliance roadmap](https://app.notion.com/p/43adba475c9b81d6bad5e24299630b50)
