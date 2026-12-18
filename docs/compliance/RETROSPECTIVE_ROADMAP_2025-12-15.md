# Agape Sovereign — Retrospective Compliance & Engineering Roadmap

**Reporting baseline:** 2025-12-15  
**Repository:** https://github.com/izrl613/agape-sovereign  
**Branch:** `main`  
**Assessment generated:** 2026-12-18  
**Assessment type:** Evidence-led retrospective; not a legal certification or independent penetration test.

## 1. Historical integrity and method

The requested reporting window begins 2025-12-15. The existing project milestone register records project initiation on 2025-12-20. Preserve both facts: the baseline is a reporting boundary, not a claim that the repository or project was created on December 15.

Evidence reviewed for this pass:
- Main-branch commit history sampled from the latest 200 commits (the available sample begins 2026-10-23).
- Current GitHub issue and pull-request records, workflow inventory, repository root and existing milestone/issue registers.
- Existing security review dated 2026-12-10, compliance roadmap and governance documentation.
- Existing Linear project and milestones, Jira project metadata, and relevant Notion implementation/architecture reports.
- Current code paths touched by the December 18 provider-validation and PDF-export work.

Coverage limits:
- This pass is not a complete forensic replay of every commit since 2025-12-15; the 200-commit evidence sample does not reach the requested baseline.
- GitHub Projects V2 board contents, Jira issue search, Devin session history and CodeRabbit hosted review history were not independently retrieved in this pass.
- No live GCP resource mutation or billing/production verification was performed.
- Findings are repository and integration observations; they are not a statement of regulatory certification.

## 2. Executive assessment

Agape Sovereign has meaningful security engineering foundations: WebAuthn/passkey authentication, client-side envelope encryption, AES-256-GCM/PBKDF2 controls, SHA-256 integrity receipts, least-privilege rules work, CI compliance checks, local Qwen inference and user-review gates for provider verification.

The key operational risk is evidence fragmentation. Project metadata, security findings, milestones and historical implementation notes are spread across GitHub, Linear, Jira, Notion and GCP. Several older documents describe superseded model routing or older security states. The Engineering Center and canonical evidence ledger should make the current implementation, historical state and external synchronization distinguishable.

## 3. Historical timeline (evidence, not retroactive timestamps)

| Period / evidence date | Recorded work | Evidence status |
|---|---|---|
| 2025-12-15 | Requested historical reporting baseline | Reporting convention only |
| 2025-12-20 | Project initiation date in MILESTONES.md | Existing project record |
| 2026-05 to 2026-07 | Compliance roadmap, data collection, analysis, PDF, admin and GCP cost tasks recorded in Linear | Existing Linear records |
| 2026-08 | Linear workspace/project and Notion implementation reports show migrated project history | Existing connected records |
| 2026-11-03 | Security audit report and later integrity reviews referenced in repository | Existing report; revalidation required |
| 2026-12-10 | Regression recovery: least-privilege Firestore rules restored, auth exports/dependencies repaired, passkey and session hardening | Existing repository milestone and integrity report |
| 2026-12-13 | Compliance CI, weekly integrity checks, CodeRabbit-style review and Devin-style autonomous task workflows documented | Existing repository milestone; external agent sessions not verified |
| 2026-12-18 | Local Qwen3.5-4B routing, IndexedDB non-extractable wrapping keys, SHA256ID footers, null-origin MCP rejection and provider-result review gate | Main-branch commits |

## 4. Control and risk register

| Domain | Current evidence | Gap / next control | Priority |
|---|---|---|---|
| Identity and access | WebAuthn/passkey and auth hardening documented | Re-test recovery, session rotation, admin role boundaries and account lifecycle end-to-end | P0 |
| Firestore / Storage | Least-privilege recovery recorded 2026-12-10 | Re-run emulator tests against every collection, owner path and default-deny rule | P0 |
| Secrets | Historical public-repository secret exposure documented | Confirm rotation/revocation and repository-history remediation; keep credentials out of source and artifacts | P0 |
| App Check / abuse | App Check and quota controls documented | Prove fail-closed enforcement on all privileged endpoints and production config | P0 |
| Zero-knowledge crypto | AES-256-GCM, PBKDF2 floor, DEK wrapping and SHA-256 receipts documented | Independent cryptographic design review, key lifecycle tests, cross-device recovery and threat model | P1 |
| Local AI privacy | Main branch routes Architect to local Qwen3.5-4B | Verify no cloud fallback, prompt/telemetry redaction, local gateway origin/auth controls and offline behavior | P1 |
| Third-party verification | Consent, field selection, receipt validation and user-review gate implemented | Contract tests per provider, verify status semantics, provider retention disclosures and revocation | P1 |
| PDF integrity | Report generation, SHA256ID footer and digest work documented | Validate page count, footer placement, digest verification, content provenance and user deletion | P1 |
| Dependency security | Dependabot, CodeQL, Trivy and npm audit workflows exist | Remove continue-on-error from release-blocking high/critical audit gates after baseline triage | P1 |
| CI/CD supply chain | Multiple deploy workflows and security gates exist | Pin third-party Actions to full commit SHAs, least-privilege job permissions, provenance and rollback tests | P1 |
| AI code review | Review workflows documented; CodeRabbit config is being added | Confirm hosted GitHub App installation, effective config and actual review checks | P2 |
| Devin automation | Devin-style workflows documented | Confirm Devin org/repo connection, indexed main branch, API credentials and session audit evidence | P2 |
| Governance and evidence | Compliance docs, audit reports and trackers exist | Canonical control IDs, evidence owners, last-tested dates, exceptions and review cadence | P2 |
| Cross-system synchronization | GitHub, Jira, Linear, Notion and GCP workspaces identified | Idempotent import, stable source IDs, field mappings, dead-letter handling and sync receipts | P2 |

## 5. Implementation roadmap

### P0 — Production trust boundary
- Re-validate Firebase Auth, WebAuthn, admin authorization and session handling.
- Re-run Firestore and Storage emulator rules tests, including cross-user access attempts.
- Confirm leaked historical credentials have been rotated and revoked.
- Enforce App Check, CSRF, quotas and deny-by-default behavior on every sensitive endpoint.
- Require security, typecheck, test and build gates before production deployment.

### P1 — Data and cryptographic assurance
- Commission an independent review of envelope encryption, DEK wrapping, recovery and SHA-256 receipt semantics.
- Test local-only Qwen behavior with network disabled and prove no silent cloud fallback.
- Add provider contract tests and explicit consent/review audit records.
- Validate generated PDF content, 22–30 page target, footer ID placement and document digest.
- Convert high/critical dependency audit findings into blocking remediation work.
- Pin GitHub Actions and verify deployment provenance/rollback.

### P2 — Agentic engineering and compliance evidence
- Install and verify CodeRabbit GitHub App; enforce review status checks only after observed successful runs.
- Connect Devin to the repository and issue tracker; require human review and CI before merge.
- Publish a control/evidence ledger with owners, tests, exceptions and next-review dates.
- Add dashboard views for GitHub issues, projects, milestones, PRs, CI, Jira, Linear, Notion and GCP.

### P3 — Governed integrations and operational maturity
- Implement canonical project-data schema and mapping registry.
- Import engineering metadata only; never sync customer identity findings or encryption keys into work trackers.
- Use idempotency keys and source IDs to prevent duplicate Jira/Linear/Notion records.
- Store only minimal sync receipts and aggregate operational state in GCP.
- Add retry queues, dead-letter handling, drift detection, deletion propagation and export/restore tests.
- Verify production traffic, monitoring, alerting, backup/restore and incident response.

## 6. Cross-system data contract

Canonical record fields:
- `sourceSystem`, `sourceId`, `sourceUrl`
- `recordType`, `title`, `description`
- `createdAtSource`, `updatedAtSource`, `effectiveDate`
- `status`, `priority`, `labels`, `milestone`
- `contentHash`, `importedAt`, `syncVersion`

Rules:
- Preserve original timestamps and status; do not backdate destination records.
- Use source ID plus source system as the idempotency key.
- Keep a human-readable mapping and translation log.
- Store project metadata, control evidence and aggregate operational telemetry only.
- Do not export customer PII, encrypted identity payloads, DEKs, passkey material, recovery secrets, raw scans or user PDFs to GitHub/Jira/Linear/Notion.
- GCP storage must follow a dedicated least-privilege service identity, retention policy and access logging.

## 7. Agent review protocol

**CodeRabbit-style reviewer:** inspect PR diffs, identify correctness/security/regression risks, provide file-level comments and summarize unresolved findings. It must not auto-approve security-sensitive changes.

**Devin-style engineering agent:** inspect linked issue/spec, plan isolated changes, edit a dedicated branch, run tests and security scans, create a PR, and provide execution evidence. It must not bypass branch protection, CI or human merge approval.

**Compliance agent:** compare implementation and configuration to control requirements, create/update findings with evidence references, and distinguish verified, unverified, not applicable and accepted-risk states.

## 8. Acceptance criteria

- Every navigation item resolves to a real data source or an explicitly labeled external workspace.
- Live status views show source and refresh time; unavailable sources are not rendered as healthy.
- Historical reports preserve actual timestamps.
- No cross-system sync writes sensitive user identity payloads.
- Duplicate imports are prevented and each import has a provenance record.
- CI blocks critical security regressions and production deployment without required checks.
- AI review findings are not treated as proof of security or compliance.
- Production claims are backed by current deployment and runtime evidence.

## 9. Source references

- [Repository main](https://github.com/izrl613/agape-sovereign)
- [Compliance roadmap](https://github.com/izrl613/agape-sovereign/blob/main/docs/compliance/ROADMAP.md)
- [Governance gates](https://github.com/izrl613/agape-sovereign/blob/main/docs/compliance/GOVERNANCE.md)
- [Milestones](https://github.com/izrl613/agape-sovereign/blob/main/MILESTONES.md)
- [Issues tracker](https://github.com/izrl613/agape-sovereign/blob/main/ISSUES.md)
- [Security integrity review 2026-12-10](https://github.com/izrl613/agape-sovereign/blob/main/docs/security/INTEGRITY-REVIEW-2026-12-10.md)
- [Linear project](https://linear.app/agape-sovereign/project/agape-sovereign-1843a1f419e8)
- [Jira project](https://agape-sovereign.atlassian.net/jira/software/projects/KAN/boards)
- [Notion implementation status](https://app.notion.com/p/3c3dba475c9b81eaaf97e8a4e3547a85)

---
This roadmap is an engineering assessment and implementation plan. It does not certify legal compliance, penetration-test completion, or production security.


## GCP metadata import — current blocker

The GitHub Actions workflow successfully authenticated to Google Cloud but the Firestore batch write failed with `PERMISSION_DENIED: Missing or insufficient permissions`. No operations-index records were written.

Required owner action: grant the exact service account used by `FIREBASE_SERVICE_ACCOUNT_AGAPE_SOVEREIGN` the minimum Firestore data-write role (typically `roles/datastore.user`) on project `agape-sovereign`, scoped according to the organization's IAM policy. Then manually run `.github/workflows/sync-engineering-operations.yml` and verify the `engineeringOperations/syncManifest` document. The workflow is manual-only until this permission is in place to avoid repeated failed writes.


## Bidirectional integration baseline

The approved integration architecture is documented in [BIDIRECTIONAL_SYNC.md](../integrations/BIDIRECTIONAL_SYNC.md). It defines canonical ownership, source IDs, timestamps, SHA-256 content hashes, field-level ownership, conflict handling, least-privilege GCP access, free-tier cost controls and the zero-knowledge exclusion boundary.

The GCP import remains blocked: the previous GitHub Actions run authenticated but Firestore writes returned `PERMISSION_DENIED`. No GCP records were written. Do not report GCP as healthy until a successful read/write test and sync manifest are verified. Prefer Workload Identity Federation over long-lived service-account JSON keys. The integration workflow remains manual until IAM is corrected.
