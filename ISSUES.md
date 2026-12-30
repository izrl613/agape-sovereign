# Agape Sovereign — Project Issues & Tracking

> **Agape Sovereign Enclave 2026**
> Active Issue Status & Bug/Feature/Vulnerability Tracking
> Last Synced: 2026-12-25

---

## 🎯 Active Strategic Epics & Milestones

- **Phase 4 Hardening**: Completed Nov 3, 2026 (Passed zero-knowledge cryptographic & memory sanitization audit).
- **Phase 5 Production Rollout**: Active in-progress (DIFF engine integration, Zero-Grey UI, 15 RPM Quota Guard).

---

## ✅ Resolved 2026-12-25

- **16-vector schema & UI/security foundation (`01a9ebd23`)**: added `REFACTOR_PLAN.md`, `docs/corpus/16-vector-schema.md`, `frontend/services/identityVectors.ts`, `frontend/services/quotaMonitor.ts`, `frontend/services/verification-test.ts`, `frontend/theme/enforcement.ts`, and `mcp-server/audit-tool.ts`.
- **Outbound webhook delivery**: signed metadata-only fan-out implemented with admin-only registration, HTTPS/SSRF guard, 15 RPM cap, bounded retries, audit log, and tests.

---

## ✅ Resolved 2026-12-21

- **Functions build regression**: leftover `repository` constant in `engineering-sync.ts` failed `noUnusedLocals`; removed, and the existing `MAX_RECORDS` cap now drives all provider queries. All gates green.

---

## ✅ Resolved 2026-12-18

- **Opaque SHA256ID regression**: `sha256IdFor` regenerated its nonce on every call outside a browser; added an in-process fallback and updated the stale test to the uppercase opaque-ID contract. All gates green.

---

## ✅ Resolved 2026-12-10 (Regression Recovery)

- **CRITICAL — Firestore isolation**: blanket `allow read, write: if request.auth != null` reverted; full 219-line least-privilege ruleset restored (owner-only receipts/enclave, default-deny catch-all).
- **Deploy blocker (regression)**: function exports removed in `66764a11a` → `authApi`/`architectApi` re-exported.
- **Runtime deps (regression)**: auth/WebAuthn/CSRF/Google Cloud packages restored to `functions/package.json`.

## ✅ Resolved 2026-12-10 (Production Readiness Pass)

- **Deploy blocker**: `functions/src/index.ts` exported no functions → `authApi` and `architectApi` are now re-exported.
- **Clean-install blocker**: several runtime imports were undeclared in `functions/package.json`; dependencies were added and `functions` builds from a fresh install.
- **Auth hardening**: unsigned `__session` fallback removed; unauthenticated passkey registration onto existing accounts rejected; anonymous registrations rejected; client-supplied `userId` no longer trusted on `verify-registration`; admin claims passed top-level.
- **Frontend auth**: hard-coded `ADMIN_EMAILS` and unverified passkey session restore removed; admin comes from verified ID-token claims.
- **Crypto**: passkey DEK wraps now use a per-device key (v2) with legacy v1 read support.
- **Quality gates**: Threat Radar migrated to the current service API; frontend typecheck, lint, 22 security tests, and both builds pass.

---

## 📋 Open Issues Tracker

### 1. Autonomous Compliance & Security Checks
- **Issue #178**: `[COMPLIANCE AGENT] Findings detected — 2026-11-08`
  - *Status*: Triaged / Under Remediation.
  - *Details*: Secret hygiene in `.env.agape-sovereign`, firestore.rules deny-all catch-all.
  - *Action*: Harden Firestore and Cloud Storage default-deny fallback rules, sanitize credentials from git tracking.
- **Issues #177, #160, #158**: Historical weekly compliance logs maintained for regulatory audit trails (ECRA 2026 / NIST CSF 2.0).

### 2. Operational & Free-Tier Cost Management
- **Issue #79**: `[GCP] Near-Zero Cost Monitoring & Logging Setup`
  - *Status*: Validated client-side batching and request batcher (`src/services/requestBatcher.ts`).
- **Issue #78**: `[Billing] Firebase > GCP Cost Analysis & Remediation Plan`
  - *Status*: Hard-capped 15 RPM guard (`src/services/quotaGuard.ts`) enforced to maintain $0.00 infrastructure cost.

---

## 🐞 Issue Reporting Templates

### Bug Report
```markdown
### 🐞 Bug Report
- **Module / Vector**: (e.g., comm_1, hw_2, envelopeService)
- **Environment**: (Browser, Web Worker, Cloud Function)
- **Observed Behavior**:
- **Expected Behavior**:
- **Cryptographic Receipt (if applicable)**: SHA-256 seal
```

### Feature Request
```markdown
### 🚀 Feature Request
- **Proposal**:
- **DIFF Category**: (Communications / Social / Hardware / Financial)
- **Zero-Knowledge Impact**: (Verification that DEK/PII is not exposed)
- **Zero-Grey Compliance**: (#0B1020 canvas + Neon Triad)
```

### Security Vulnerability Report
```markdown
### 🛡️ Security Vulnerability Report
- **Threat Vector**: (e.g., PII leak, prototype pollution, memory retention)
- **Severity**: (Critical / High / Medium / Low)
- **Remediation**:
```
