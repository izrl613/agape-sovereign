# Agape Sovereign — Codebase Integrity & Security Review

- **Run:** manual "first run" kickoff — 2026-12-11 20:42 EST (2026-12-12T01:42Z)
- **Repository:** `github.com/izrl613/agape-sovereign` (PUBLIC), default `main`
- **HEAD:** `13d66032d` — fix(ci): clear audit gate, wire functions typecheck, verify claim-based admin gate (**unpushed**)
- **Scope:** (1) directory, (2) files/config, (3) GitHub repository
- **Mode:** read-only review; no source files modified
- **Limits:** `gitleaks`/`trufflehog`/`semgrep` not installed; `gh` unauthenticated ⇒ GitHub protection checks marked **unverified**

---

## Verdict

| Scope | Verdict | Δ vs 2026-12-11 AM | Driver |
|---|---|---|---|
| 1 — Directory | **NOT-KNOXED** | unchanged | 15 debug logs, 12 worktrees, 49 `* 3.py` dupes, 798 MB pack |
| 2 — Files | **PARTIAL-KNOX** | ↑ improved | 0 critical advisories now; history secrets + App Check fail-open remain |
| 3 — GitHub | **NOT-KNOXED** | unchanged | public, protection unverifiable, 2 unpinned `@master` actions, 1 unpushed commit |
| **Overall** | **NOT-KNOXED** | ↑ | two CRITICAL/HIGH blockers remain (C2 history secret, C4 App Check) |

---

## SCOPE 1 — Directory

| Path | Entries | Note |
|---|---|---|
| `agents/` | 45 | incl. 49 `* 3.py` conflicted duplicates |
| `skills/` | 31 | |
| `plugins/` | 10 | |
| `mcp_server/` | 5 | |
| `functions/` | 20 | Node 22 |
| `scripts/` | 39 | |
| `docs/corpus/` | 3 | **0 modified** — raw kept read-only ✅ |
| `.github/` | 5 | 12 workflows, 0 duplicates ✅ |
| root | 186 | docs, PDFs, media |

**[HIGH] D1 — 15 `firebase-debug*.log` on disk (872 KB).** Ignore rule is correct (`.gitignore:74`, verified by `git check-ignore`), but the files persist and are world-readable to local processes. `rm -f firebase-debug*.log`.

**[MEDIUM] D2 — 12 nested worktrees under `.claude/worktrees/`.** Full duplicate checkouts containing `envelope.ts` and passkey code — drift hazard. Remove with `git worktree remove` then delete `.claude/`.

**[MEDIUM] D3 — 49 `agents/**/* 3.py` duplicates** (e.g. `zero_knowledge_validator 3.py`, `aes_gcm_sha256_encryption 3.py`). Two sources of truth for security logic.

**[MEDIUM] D4 — 798.43 MiB pack, 154k objects, 33 garbage objects (7.12 MiB), orphan `.idx` without `.pack`.** `git gc --prune=now`, then `filter-repo` slimming.

**[PASS] D5 — No tracked vendor/build trees** (0 `node_modules/`, 0 `dist/`), no submodules, no `160000` gitlinks.

**[PASS] D6 — 106 tracked binaries** (largest `OPERATION FRAMEWORK.PDF` 24.7 MB) — acceptable but heavy; move to LFS.

**[PASS] D7 — Local secrets ignored and 0600:** `.env`, `.env.keys`, `functions/.env`, `functions/.env.agape-sovereign`, `backend/.env.local` all `!!`.

---

## SCOPE 2 — Files

### [PASS] C1 — Firestore rules remain hardened
Catch-all deny (`:133-135`), owner-scoped `users/{uid}` with `write: false` (`:143`,`:145`), `enclave` owner-only + `hasOnly(['passkeyWrap','recoveryCodeWrap'])` + length caps (`:148-152`), `receipts` schema-validated with immutable `sha256Id/moduleId/sovereignId` and no delete (`:156-162`), server-only `passkeyCredentials`/`passkey_challenges`/`diff_scans` (`:166`,`:211`,`:216`), admin gated on `request.auth.token.admin == true` only — no client-writable `admin`/`role` trust, confirmed by the new compliance check in `compliance.yml:135-149`.

**[MEDIUM] C1b — `anonymous: true` still on** (`firebase.json:259`).

### [CRITICAL] C2 — Secrets still in public history (unrotated)
`git show 10143bc9c:functions/.env` still returns `GEMINI_API_KEY` and `PASSKEY_COOKIE_SIGNING_KEY`. No `filter-repo` evidence; repo public throughout. Rotate both, invalidate sessions, then purge history and force-push.

### [PASS ↑] C3 — Dependency advisories: zero critical
| Target | Before | Now |
|---|---|---|
| root | 21 (1 crit, 6 high) | **14** — 1 high, 13 moderate, 0 critical |
| `functions/` | 70 (2 crit, 4 high) | **62** — 4 high, 58 moderate, 0 critical |
| `firebase-tools` | 14.x | **15.39.0** (removes the critical `tar` advisory) |

Root cause of the improvement: commit `13d66032d` ("clear audit gate") + `npm audit fix` in frontend/functions (`cross-spawn`, `websocket-driver`, firebase 13.5 chain). Totals match the commit message's claim (0 critical / 5 high). Remaining highs are mostly transitive; the 9 open Dependabot PRs are still unmerged, so the queue will re-open.

### [HIGH] C4 — App Check still fail-open in production
```
functions/src/auth.ts:245   if (process.env.RECAPTCHA_ENABLED !== "true") return next();
functions/src/architect-ai.ts:87-91   console.error(...) // then continues
```
The 2026-12-10 deploy log printed the CRITICAL banner, i.e. `RECAPTCHA_ENABLED` is not `"true"` in `functions/.env` — so auth endpoints currently accept unverified clients. Bot traffic can consume the 15 RPM budget.
Remediation: remove the `return next()` branch and fail startup when the flag is absent.

### [PASS] C5 — Zero-knowledge envelope (re-verified)
```
Subject 8b29fc30…b69726 | Receipts verified 16 | Score 48/100
✓ tampered receipt rejected   ✓ wrong secret rejected (GCM auth failure)
✓ non-AES-256-GCM rejected    ✓ KDF iterations < 210000 rejected
✓ 2 action(s) blocked (no transport configured)   ✅ SECURE AUTOMATION VERIFIED
```
Fixed `AES-256-GCM` / `PBKDF2-SHA-256` / 210,000 iterations; fresh 96-bit IVs; key wipe.

### [PASS] C6 — Plugin registry
`verify-plugins.ts`: 16 vectors, 16 receipts, sealed envelope, fixed params, duplicate-tool and non-ZK-PII plugins rejected → ✅.

### [PASS] C7 — DEK never server-side
`mcp_server/automation/server.py` rejects `passkey`/`recovery`/`dek`/`ssn` and only metadata-validates envelopes.

### [PASS] C8 — WebAuthn
`functions/src/auth.ts` verifies registration/authentication with per-request `expectedOrigin`/`rpId` (`:562`, `:584`, `:620`, `:639`). `backend/auth/passkey-handler.ts` remains dead code (not deployed).

### [PASS] C9 — Rate caps
`architect-ai.ts:75 max: 15` / 60 s; auth 15 min & 1 h windows; MCP 15 RPM bucket.

### [MEDIUM] C10 — Firebase web API key repo-wide + allowlisted
`AIzaSyAKooAY5zYjxsCrcSAXjm--a77GQ2E4u9g` across `firebase-config.json:10`, `DEPLOYMENT_GUIDE.md:79`, `QUICKSTART.md:30`, `wiki/*`, allowlisted at `.gitleaks.toml:36`. Referrer/API restrictions **unverified**.

### [PASS] C11 — UI palette
No gray/grey/slate-1..4 hits in `frontend/src` or `frontend/components`; neon tokens present (`#00D4FF` ×267, `#FF7A18` ×114, `#FF2E9F` ×99).

### [PASS] C12 — Corpus untouched (0 changes).

### [INFO] C13 — Retention/legal
Still no canonical `RETENTION.md`; retention/DSAR language is scattered across `docs/compliance/`, `docs/SECURITY_AUDIT_REPORT.md`, `docs/ARCHITECT_AI_CANONICAL_SPEC.md`.

---

## SCOPE 3 — GitHub Repository

**[CRITICAL] G1 — Public repo; protection present but bypassable/unverifiable.** `visibility: public`, `/rulesets → []`, `/branches/main/protection → 401`. Empirically, the 2026-12-10 push reported "Bypassed rule violations … 3 of 3 required status checks are expected", so classic protection exists but at least one identity bypasses it. Now there is also **1 unpushed commit** (`13d66032d`) that touched lockfiles and CI.

**[HIGH] G2 — 2 unpinned third-party Actions** — `appflow.yml:188 snyk/actions/node@master`, `appflow.yml:217 aquasecurity/trivy-action@master`; everything else is tag-pinned (`@v4`/`@v3`), itself mutable. Only `antigravity-agent.yml` uses SHA pins.

**[HIGH] G3 — Write-scoped CI with long-lived credentials** — `appflow.yml` requests `contents/pages/id-token/security-events: write`; `antigravity-agent.yml:23 contents: write` + `ANTIGRAVITY_RELAY`; deploy jobs receive `FIREBASE_SERVICE_ACCOUNT_AGAPE_SOVEREIGN`, `GEMINI_API_KEY`, `PASSKEY_COOKIE_SIGNING_KEY`.

**[MEDIUM] G4 — 48 remote branches**; local `main` is 1 ahead, 0 behind.

**[MEDIUM] G5 — 9 open Dependabot PRs, 12 open issues.** Unmerged queue will re-introduce advisories.

**[MEDIUM] G6 — History scan (heuristic).** Real: `functions/.env` at `10143bc9c`. Benign: `ghp_...` placeholders, gitleaks regex, vendor PEMs. `.env.keys` never committed (0 hits). `gitleaks git` not available locally — install and require the `security-scan` job.

**[LOW] G7 — Review artifacts untracked.** `docs/security/INTEGRITY-REVIEW-2026-12-11.md(.sha256)` uncommitted.

---

## Delta Summary

| Item | 12-11 AM | This run | Status |
|---|---|---|---|
| Dependency criticals | 1 root / 2 functions | **0 / 0** | **Fixed** |
| Total advisories | 21 root / 70 functions | 14 / 62 | Improved |
| firebase-tools | 14.23.0 | 15.39.0 | Improved |
| Compliance admin gate | email allowlist check | custom-claim assertion | Improved |
| Secrets in public history | present | **present** | Open |
| App Check fail-open | present | **present** | Open |
| Unpinned `@master` actions | 2 | 2 | Open |
| Debug logs on disk | 15 | 15 | Open |
| Worktrees / dupes | 12 / 49 | 12 / 49 | Open |
| Push state | in sync | **1 unpushed** | Regression |

## Priority
1. **Now:** rotate `GEMINI_API_KEY` + `PASSKEY_COOKIE_SIGNING_KEY`; purge history (C2).
2. **Now:** `auth.ts:245` fail-closed + `RECAPTCHA_ENABLED=true`; redeploy (C4).
3. **Now:** push `13d66032d`; then `rm -f firebase-debug*.log`, drop 12 worktrees, drop 49 `* 3.py` (G1/D1–D3).
4. **This week:** ruleset with empty bypass list; SHA-pin Actions; merge Dependabot PRs; disable anonymous auth (G1–G3, C1b, C3).
5. **Next:** `git gc` + `filter-repo` slimming; canonical retention policy (D4, C13).

## Verification Evidence
```
npm audit --omit=dev (root)      → 14 (1 high, 13 moderate, 0 critical)
npm audit --omit=dev (functions) → 62 (4 high, 58 moderate, 0 critical)
node scripts/run-secure-scan.ts  → ✅ 16/16 receipts, tamper+downgrade rejected, fail-closed
node scripts/verify-plugins.ts   → ✅ 16 vectors, fixed params, contract enforced
git show 10143bc9c:functions/.env → GEMINI_API_KEY + PASSKEY_COOKIE_SIGNING_KEY present
git rev-list --left-right --count origin/main...HEAD → 0  1
curl /rulesets → []   |  /branches/main/protection → 401  |  heads → 48  |  PRs → 9
```
