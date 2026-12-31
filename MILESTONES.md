# Project Milestones: Sovereign Digital Identity

**Project Initiation Date:** 2025-12-20

## 🟢 Milestone 1: Foundation & Architecture
**Timeline:** 2025-12-20 $\to$ 2026-01-31
- [x] **Concept Definition**: Establishing the 16 Identity Vector framework.
- [x] **Architecture Blueprint**: Designing the Zero-Knowledge flow.
- [x] **Triple-Path Auth**: Implementing Passkey, Google, and ANON bypass.
- [x] **Core Environment**: Setup of the initial codebase and development environment.

## 🟢 Milestone 2: The Vectorization Phase
**Timeline:** 2026-02-01 $\to$ 2026-04-15
- [x] **Third Party Agent (TPA) Framework**: Designing the verification gateway.
- [x] **API Integration**: Connecting all 16 vectors to production-grade APIs (Plaid, Onfido, etc.).
- [x] **Dynamic UI Implementation**: Replacing forms with a card-based Identity Feed.
- [x] **Encrypted Handoff**: Establishing AES-256 data packets for transfer to Architect AI.

## 🟢 Milestone 3: The AI Brain (Architect AI)
**Timeline:** 2026-04-16 $\to$ 2026-08-30
- [x] **MCP Server Implementation**: Building the local knowledge layer.
- [x] **Model Integration**: Integrating `qwen3-vl:4b` and `gemma 4:12b` for offline synthesis.
- [x] **Synthesis Engine**: Implementing the logic to aggregate 16 vectors into a single identity profile.
- [x] **Local-First Infrastructure**: Ensuring all AI operations occur locally for absolute privacy.

## 🟢 Milestone 4: Sovereign Release & Security Hardening
**Timeline:** 2026-09-01 $\to$ 2026-11-03
- [x] **Passkey Gating**: Implementing hardware handshake for report release.
- [x] **Envelope Encryption Core**: AES-256-GCM client-side wrapping with WebAuthn & Recovery secrets.
- [x] **Memory Sanitization**: Strict buffer zero-filling post-crypto operations.
- [x] **Cryptographic Peppering**: Server-side peppered SHA-256 tamper-proof seals.
- [x] **Security Audit 2026-11-03**: Complete automated test verification and zero-knowledge compliance audit.

## 🟡 Milestone 5: Sovereign Enclave 2026 & Production Rollout
**Timeline:** 2026-11-04 $\to$ Present (Active)
- [x] **16 DIFF Vectors Engine**: Differential modules organized into 4 categories (Communications, Social/Deep Web, Hardware/Network, Financial/Legal).
- [x] **Strict Zero-Grey UI**: Full AEGIS/Sovereign Dark Blue (`#0B1020`) and Neon Triad theme implementation.
- [x] **Client-Side MCP Web Worker**: Offloading cryptographic hashing & Gemini AI queries without UI jank.
- [x] **Zero-Cost Quota Guard**: Hard 15 RPM cap and batching for Firebase free-tier stability.
- [x] **16-Vector Schema & UI/Security Foundation (2026-12-25)**: Added `REFACTOR_PLAN.md`, `docs/corpus/16-vector-schema.md`, `frontend/theme/enforcement.ts`, and `mcp-server/audit-tool.ts` (`01a9ebd23`).
- [x] **Broken Foundation Cleanup (2026-12-26)**: Removed `frontend/services/identityVectors.ts`, `frontend/services/quotaMonitor.ts`, and `frontend/services/verification-test.ts` (broken, unreferenced; frontend typecheck clean).
- [x] **Production Readiness Hardening (2026-12-10)**: Restored function exports, declared missing runtime dependencies, closed unsigned-cookie / passkey-takeover / client-userId trust paths, fixed top-level admin claims, removed hard-coded admin emails, moved passkey DEK wraps to a per-device key, and repaired the Threat Radar + typecheck. Lint, typecheck, 22 tests, and frontend/functions builds all pass.
- [x] **Regression Recovery (2026-12-10)**: Reverted the blanket authenticated Firestore rule to the full least-privilege ruleset, re-exported `authApi`/`architectApi`, restored WebAuthn/CSRF/Google Cloud runtime dependencies, and added `docs/security/INTEGRITY-REVIEW-2026-12-10.md`.
- [x] **Production Phase Pass (2026-12-13)**: Restored the 2026-12-12 integrity review artifacts, reverted hosting cache churn, updated milestone and wiki docs. Lint, typecheck, 22 security tests, plugin registry verification, and the 16-vector secure scan all pass.
- [x] **Automation Flow Update (2026-12-13)**: Removed the duplicate one-shot "Daily codebase integrity security review", fixed the Weekly codebase integrity security review (removed stray expiry), converted the Project phase workflow to a daily cron, and added "Daily code review" (CodeRabbit-style) and "Autonomous task" (Devin-style) automations.
- [x] **CodeRabbit/Devin Feature Parity (2026-12-13)**: Added Weekly code review (cron `0 3 * * 1`), On-demand code review (one-shot at trigger), and Self-review (one-shot at trigger) automations.
- [x] **Test Timeout Adjustment (2026-12-14)**: Raised per-test timeouts to 20s for the heavy PBKDF2 (210k iteration) DEK wrap/receipt tests in `tests/auth-runtime.test.ts` and `tests/module-receipt.test.ts`, eliminating 5s default timeouts.
- [x] **Cleanup Pass (2026-12-20)**: Removed stray duplicate untracked files (frontend/src/auth/, frontend/src/components/) and refreshed workspace_outputs/app-receipt.json timestamp.
- [x] **Production Phase Pass (2026-12-21)**: Re-verified all checks (22/22 tests, typecheck, lint) with no new errors or deprecated code found; no code changes required.
- [x] **Static Assets & App Check Wiring (2026-12-22)**: Added favicon/apple-touch icons, PRIVACY.pdf, SPA rewrites for /login, /dashboard, /alpha, /terms, /privacy, /contact, bumped service worker cache version, wired App Check (reCAPTCHA Enterprise) headers into passkey fetches and PasskeyManager requests, un-ignored frontend/public/privacy/PRIVACY.pdf.
- [x] **Production Phase Pass (2026-12-19)**: Re-verified all checks (22/22 tests, typecheck, lint, plugin verification, secure scan) with no new errors or deprecated code found; no code changes required.
- [x] **Privacy Cleaner, Air-Gap Lock Screen, and Functions Sync (2026-12-24)**: Added Privacy Cleaner view/service (`frontend/components/PrivacyCleanerView.tsx`, `frontend/services/privacyCleanerService.ts`) wired into the CLEANER view, `/dashboard/cleaner` route, LeftNav, and Dashboard quick action; exposed `airGated`/`lockdownReceipt` from SovereignContext and render `AirGatedLockScreen` when air-gated; fixed the Threat Radar countermeasure log double-entry (executeCountermeasure persists); regenerated `functions/lib/process-identity-vectors.js` from src (App Check + Firebase Auth fail-closed gate, stabilityScore fix).
- [x] **Production Phase Pass (2026-12-24)**: Re-verified all checks (27 tests / 5 files, typecheck, lint, frontend build, functions build/typecheck, plugin verification, secure scan) with no new errors or deprecated code found.
- [x] **Production Phase Pass (2026-12-25)**: Re-verified all checks (27 tests / 5 files, typecheck, lint, frontend build, functions build/typecheck, plugin verification, secure scan) with no new errors or deprecated code found; no code changes required.
- [x] **Login & HomePage A11y Updates (2026-12-27)**: Removed the optional email input from LoginPage (passkey login no longer requires an email; "Register Passkey" now always shows and uses a device-generated pseudo-email), removed the now-unused email state, and added HomePage CSS improvements (focus-visible outline, 44px touch targets, responsive tweaks, prefers-reduced-motion support).
- [x] **Production Phase Pass (2026-12-27)**: Re-verified all checks (32 tests / 6 files, typecheck, lint, frontend build) with no new errors or deprecated code found.
- [x] **Production Phase Pass (2026-12-28)**: Re-verified all checks (32 tests / 6 files, typecheck, lint, frontend build, plugin verification, secure scan) with no new errors or deprecated code found; no code changes required.
- [x] **Production Phase Pass (2026-12-29)**: Re-verified all checks (32 tests / 6 files, typecheck, lint, frontend build, plugin verification, secure scan) with no new errors or deprecated code found; no code changes required.
- [x] **HomePage & ModuleSplash Accessibility Updates (2026-12-29)**: HomePage category filters now expose `aria-pressed`/`title` and a `role="status"` filter summary; module cards converted from clickable `div`s to real buttons with CSS reset; ModuleSplash dialog wired with `aria-labelledby`, made scrollable via `maxHeight`/`overflowY`, and gained focus-visible and `prefers-reduced-motion` CSS.
- [x] **Production Phase Pass (2026-12-30)**: Re-verified all checks (32 tests / 6 files, typecheck, lint, frontend build, plugin verification, secure scan) with no new errors or deprecated code found; no code changes required.
- [x] **Stray FinderBar Electron Scaffold Removal (2026-12-31)**: Removed the stray `finder-mac/` Electron scaffold (25 files) — duplicate/unreferenced scaffolding, not part of the production phase.
- [x] **Production Phase Pass (2026-12-31)**: Re-verified all checks (32 tests / 6 files, typecheck, lint, frontend build, plugin verification, secure scan) with no new errors or deprecated code found.
- [ ] **Final Hardware-Bound Production Deploy**: Live rollout and production traffic validation on sovereign.nyc.
- [ ] **Public Beta Launch**: Sovereign user onboarding and enclave distribution.


## 🧭 Retrospective Governance & Integration Track (Reporting baseline: 2025-12-15)

> Historical reporting baseline only. The project initiation date remains 2025-12-20 as recorded above. All source commit, issue, milestone and deployment timestamps must remain unchanged.

- [x] **Opaque SHA256ID test alignment (2026-12-18)**: stable per-scope nonce in non-browser contexts; test updated to the uppercase opaque-ID contract. Lint, typecheck, 22 tests and both builds pass.
- [x] **Engineering sync build fix (2026-12-21)**: removed stale GitHub constant and applied the `MAX_RECORDS` cap to all providers; functions build green.
- [x] **Outbound webhook delivery (2026-12-25)**: HMAC-SHA256-signed, metadata-only event fan-out with SSRF guard, 15/min cap, bounded retries, admin API, Firestore default-deny, and 10 new tests (32 total).
- [ ] **P0 — Production Trust Boundary**: Re-validate passkey/admin/session authorization, Firebase rules, App Check, CSRF, quota enforcement and secret rotation with current test evidence.
- [ ] **P1 — Cryptographic & AI Assurance**: Independent review of envelope crypto/DEK lifecycle/SHA256ID, local Qwen-only boundary, provider consent receipts and PDF integrity.
- [ ] **P1 — CI/CD Supply Chain**: Pin GitHub Actions, make high/critical dependency findings blocking, validate deployment provenance and rollback.
- [ ] **P2 — Devin & CodeRabbit Operations**: Verify actual external app installations, repository indexing, review checks and session evidence; do not equate workflow labels with vendor execution.
- [ ] **P2 — Compliance Evidence Ledger**: Map controls to code paths, tests, artifacts, owners, last-tested dates and exceptions.
- [ ] **P3 — Cross-System Project Data**: Idempotent engineering metadata synchronization across GitHub, Jira KAN, Linear AGA, Notion and GCP; exclude customer identity data and cryptographic secrets.
- [ ] **P3 — Production Operations**: Verify sovereign.nyc live deployment, runtime telemetry, alerting, backup/restore, incident response and deletion propagation.

See [docs/compliance/RETROSPECTIVE_ROADMAP_2025-12-15.md](docs/compliance/RETROSPECTIVE_ROADMAP_2025-12-15.md) for the evidence-led assessment and acceptance criteria.
