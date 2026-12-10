# Agape Sovereign — Codebase Integrity & Security Review

- **Date:** 2026-12-10
- **Repository:** `github.com/izrl613/agape-sovereign` (PUBLIC), default branch `main`
- **HEAD:** `66764a11a802d5158a06922ddb37231f4c71ea8e` — refactor: update firebase configuration, workflows, and genkit sample integration
- **Scope:** (1) directory/inventory, (2) files/source & config, (3) GitHub repository state
- **Mode:** read-only review; no source files were modified
- **Environment limits:** `gitleaks`, `trufflehog`, `semgrep` are not installed; `gh` is unauthenticated. GitHub checks were performed via unauthenticated REST API where possible and are marked accordingly.

---

## Verdict

| Scope | Verdict | Rationale |
|---|---|---|
| 1 — Directory | **NOT-KNOXED** | Stray logs, conflicted-copy/worktree debris, unignored agent-tool dirs, 798 MB pack |
| 2 — Files | **NOT-KNOXED** | World-readable-by-any-authenticated-user Firestore rules + anonymous auth; secrets in public git history; fail-open App Check path |
| 3 — GitHub | **NOT-KNOXED** | Public repo, no branch protection/rulesets, unpinned third-party actions, 48 remote branches |
| **Overall** | **NOT-KNOXED** | Fix CRITICAL-1 and CRITICAL-2 before any further public exposure |

---

## SCOPE 1 — Directory

### Inventory
| Path | Role |
|---|---|
| `agents/`, `agents/secure/` | Orchestrator, probes, vectors, receipts, envelope, remediation |
| `skills/` | 30+ skill packs incl. `agape-sovereign`, `sovereign-security-review` |
| `plugins/` | `zero-knowledge`, `identity-vectors`, `automation` + contract |
| `mcp_server/` | `server.py` + `automation/` blind MCP server |
| `functions/` | Deployed Cloud Functions (`firebase.json` → `functions`) |
| `frontend/`, `src/`, `client/`, `backend/` | App surfaces (note: `backend/` is **not** deployed by `firebase.json`) |
| `scripts/`, `docs/corpus/`, `.github/` | Tooling, corpus, CI |

### Findings

**[HIGH] D1 — CI/debug logs present and unignored.**
`firebase-debug 2.log`, `3.log`, `4.log`, `5.log` (≈326 KB) are untracked but `.gitignore` only matches `firebase-debug.log`, not the space-suffixed variants. Debug logs routinely echo env var names/values.
Location: repo root; `.gitignore` line "firebase-debug.log".
Remediation: `rm -f firebase-debug*.log`, generalize the ignore rule to `firebase-debug*.log`, and enable `git config core.excludesfile` backups.

**[MEDIUM] D2 — Conflicted-copy debris and a nested worktree.**
`agents/* 3.py`, `skills/* 2`, `backend/.env.local`, and `.claude/worktrees/suspicious-varahamihira-a46dcd/` (a full second checkout containing `.env`-adjacent files, 25 MB PDFs, duplicate `envelope.ts`) exist inside the project. The worktree contains its own copies of security code, which invites drift and stale-secret exposure.
Remediation: delete `.claude/` before archiving; add `.claude/` + `.devin/` + `.codex/` + `.kilo/` + `.rowboat/` + `.antigravity/` + `.artifact-data/` to `.gitignore` (only `.agent/`, `.agents/`, `.claude/`(yes), `.metadata/`, `.skills/`, `.unsloth_tool_output/` are currently ignored — the others are not).

**[MEDIUM] D3 — Repository weight.**
`git count-objects -vH` → `in-pack: 154490`, `size-pack: 797.78 MiB`, plus 33 garbage objects (7.12 MB) and a corrupt/absent pack pair (`pack-0228299a….idx` without `.pack`), which will break `git gc`/clone integrity checks.
Remediation: `git gc --prune=now --aggressive` after removing the orphan `.idx/.rev`; consider `git filter-repo` history slimming (see C2).

**[LOW] D4 — Permission inconsistency.**
Project root and several dirs are `0700` while files are mixed `0600`/`0644` (e.g. `.github/workflows/*.yml`, `firestore.rules` are `0644`). No group/other-readable secret files found; `.env` and `.env.keys` are correctly `0600`.
Remediation: normalize to `0700`/`0600` for local-only config.

**[PASS] D5 — No tracked build/vendor trees or submodules.**
`git ls-files` contains 0 `node_modules/`, `dist/`; `.gitmodules` is empty; no `160000` gitlinks.

**[PASS] D6 — Secrets are ignored/untracked locally.**
`.env` (146 B) and `.env.keys` (3.6 KB) exist with `0600`, are git-ignored, and are not in `HEAD`.

---

## SCOPE 2 — Files

### [CRITICAL] C1 — Firestore rules grant every authenticated user full read/write, and anonymous auth is enabled
```
firestore.rules
1  rules_version = '2';
2  service cloud.firestore {
3    match /databases/{database}/documents {
4      match /{document=**} {
5        allow read, write: if request.auth != null;
6      }
7    }
8  }
```
Combined with `firebase.json` → `auth.providers.anonymous: true`, any unauthenticated visitor can call `signInAnonymously()` and obtain `request.auth != null`, giving full read/write over every collection — including encrypted identity blobs, receipts, and user metadata. There is no `hasOnly`, no owner check, no field validation, no size cap. This violates the Zero-Knowledge/operational-isolation mandate even though payloads are encrypted (metadata, existence, and destructive writes are all exposed).

Remediation (fail-closed default-deny):
```
match /users/{uid} {
  allow read, write: if request.auth != null && request.auth.uid == uid;
  allow create: if request.auth.uid == uid
    && request.resource.data.keys().hasOnly([...])
    && request.resource.data.size() < 1000000;
}
match /{document=**} { allow read, write: if false; }
```
Also disable `anonymous` if not required by the product, and add emulator rule tests.

### [CRITICAL] C2 — Live-looking secrets committed to a PUBLIC repo history
`functions/.env` was committed in `10143bc9c` and removed in `3ac5a64d2`, but the blob remains fetchable from the public remote. Keys present (values redacted here):

| Variable | Commit | Status |
|---|---|---|
| `GEMINI_API_KEY` (39 chars) | `10143bc9c` | Removed from HEAD; **must be rotated** |
| `PASSKEY_COOKIE_SIGNING_KEY` | `10143bc9c` | Removed from HEAD; **must be rotated** |
| `RECAPTCHA_ENABLED`, `WEBAUTHN_RP_ID/ORIGIN`, `GEMINI_MODEL` | `10143bc9c` | Non-secret |

The leaked values no longer match current local `.env` values, but any key that was ever pushed must be treated as compromised.
Remediation: rotate both keys in Google AI Studio / hosting secrets, invalidate sessions signed with the old cookie key, then purge history (`git filter-repo --path functions/.env --invert-paths`) and force-push; add `functions/.env` to the gitleaks allowlist as *ignored*, not *allowed*.

### [HIGH] C3 — Vulnerability backlog
| Target | Result |
|---|---|
| root `npm audit --omit=dev` | **21 vulns** — 1 critical, 6 high, 14 moderate |
| `functions/` `npm audit --omit=dev` | **68 vulns** — 2 critical, 4 high, 62 moderate |
| Notable | `zod < 4.6.6` memory exhaustion (GHSA-mrhx-c7xc-m3w5, high) in both trees; `websocket-driver` DoS family; `retry-request`/`teeny-request` |
| Version drift | `functions/package.json` declares `firebase-admin ^13.6.0`, `firebase-functions ^7.0.0`; open Dependabot PRs show installed `13.10.0` and pending eslint 8→10 |

Remediation: merge the 5 open Dependabot PRs, pin `zod ^4.6.6`, run `npm audit fix` in `functions/`, and enable `npm audit --audit-level=high` in CI as a blocking gate.

### [HIGH] C4 — App Check is fail-open on the auth surface
```
functions/src/auth.ts:245
  if (process.env.RECAPTCHA_ENABLED !== "true") return next();
```
`architect-ai.ts` enforces App Check unconditionally (`401` without a valid `X-Firebase-AppCheck`), but the auth endpoints silently skip verification when the env var is absent or misspelled. That is a config-dependent bypass of the bot/quota mandate, and `architect-ai.ts:87` only `console.error`s instead of refusing to boot.
Remediation: remove the `return next()` branch; require `RECAPTCHA_ENABLED=true` at startup (`process.exit(1)` otherwise); apply the same verifier middleware to `auth.ts` and `process-identity-vectors.ts`.

### [PASS] C5 — Zero-knowledge envelope
`agents/secure/envelope.ts` fixes `AES-256-GCM` / `PBKDF2-SHA-256` / 210,000 iterations, refuses weaker ciphers/KDF floors, uses fresh 96-bit IVs, and zeroes raw key bytes. `node scripts/run-secure-scan.ts` output:
- 16/16 receipts verified, tamper detection rejects modified receipt
- recovery-code round-trip decrypts; wrong secret rejected (GCM auth failure)
- non-AES-256-GCM and iterations < 210,000 rejected
- remediation fail-closed (`FailClosedTransport`, 2 actions blocked)

**[PASS]** `node scripts/verify-plugins.ts`: 16 canonical vectors, fixed envelope params, duplicate-tool and non-ZK-PII plugins rejected.

### [PASS] C6 — DEK never reaches the server
`mcp_server/automation/server.py` rejects payloads containing `passkey`, `recovery`, `dek`, `ssn`, and only validates envelope metadata ("never decrypts envelopes", `:443`). No server-side decrypt path found in `functions/src`.

### [PASS] C7 — WebAuthn verification parameters
`functions/src/auth.ts` calls `verifyRegistrationResponse` / `verifyAuthenticationResponse` with `expectedOrigin` and `rpId` derived per-request (`:562`, `:584`, `:620`, `:639`). `backend/auth/passkey-handler.ts` hardcodes `sovereign.nyc`. Caveat: `backend/` is **not** part of the deployed functions codebase (`firebase.json` source = `functions`), so it is dead code — remove or move under `functions/` to avoid a false sense of coverage.

### [MEDIUM] C8 — Duplicated App Hosting backends
`firebase.json` declares the `agape-sovereign` apphosting backend **nine times** with the same `backendId` and near-identical `ignore` lists (only the first four set `alwaysDeployFromSource`). This is ambiguous deploy configuration and can cause nondeterministic rollout behavior.
Remediation: reduce to a single entry.

### [MEDIUM] C9 — Firebase web API key allowlisted repo-wide
`AIzaSyAKooAY5zYjxsCrcSAXjm--a77GQ2E4u9g` appears in `firebase-config.json`, `firebase-applet-config.json`, `DEPLOYMENT_GUIDE.md`, `QUICKSTART.md`, and `wiki/*`, and is explicitly allowlisted in `.gitleaks.toml:36`. Firebase web keys are public identifiers, but they are only safe when restricted.
Remediation: confirm API-key HTTP-referrer/API restrictions in Google Cloud Console; restrict to `sovereign.nyc` + App Check; keep the allowlist but document the reasoning.

### [MEDIUM] C10 — Duplicate/legacy workflow and source trees
`appflow.yml` + `appflow 2.yml`, `compliance.yml` + `compliance 2.yml`, `deploy.yml` + `deploy 2.yml`, `security-scan.yml` + `security-scan 2.yml`, `auto-wiki.yml` + `auto-wiki 2.yml`, `static.yml` + `static 2.yml` all exist. Duplicates double CI cost/quota and drift (e.g. only the " 2" copies carry newer pins). Same pattern in `agents/`, `skills/`.
Remediation: keep one canonical copy of each; delete the `* 2.*` variants.

### [PASS] C11 — UI palette mandate
No gray/grey/slate/zinc/neutral utility classes found in `frontend/src`, `frontend/components`, `frontend/index.css` (excluding approved slate-50/900). Neon triad tokens (`#FF2E9F`, `#00D4FF`, `#FF7A18`) with `#0B1020` / `#F8FAFC` are present across 20+ components.

### [PASS] C12 — Rate cap
`functions/src/architect-ai.ts:73` `max: 15` (15 RPM), `process-identity-vectors.ts:61`, `auth.ts:225/234`, and `mcp_server` token bucket (15 RPM / 15 burst) match the Warden mandate.

---

## SCOPE 3 — GitHub Repository

### Findings

**[CRITICAL] G1 — Public repo + no branch protection**
- `private: false`, `visibility: public`
- `GET /rulesets` → `[]` (no rulesets)
- `GET /branches/main/protection` → `401` (unauthenticated; **not verifiable** without a token, but the empty ruleset list strongly indicates no protection)
- Anyone can fork and open PRs; `main` can be force-pushed or deleted by any collaborator.

Remediation: add a ruleset on `main` — require PR, 1 approval, dismiss stale reviews, block force-push/deletion, require `security-scan` + `compliance` checks, require signed commits.

**[HIGH] G2 — Unpinned third-party Actions**
- `.github/workflows/appflow 2.yml:171` → `snyk/actions/node@master`
- `.github/workflows/appflow 2.yml:200` → `aquasecurity/trivy-action@master`
- `.github/workflows/appflow.yml` mirror has the same pattern
`antigravity-agent.yml` correctly pins checkout/setup-node by SHA, which shows the standard is known but not applied.

Remediation: pin every third-party action to a full commit SHA (Dependabot `github-actions` ecosystem can maintain these).

**[HIGH] G3 — Write-scoped CI with long-lived cloud credentials**
`deploy.yml` / `deploy 2.yml` and `appflow*.yml` inject `FIREBASE_SERVICE_ACCOUNT_AGAPE_SOVEREIGN`, `GEMINI_API_KEY`, `PASSKEY_COOKIE_SIGNING_KEY` into jobs; `antigravity-agent.yml` grants `contents: write` and receives `ANTIGRAVITY_RELAY`. Combined with unpinned actions and a public repo, a compromised action can exfiltrate the service-account JSON.
Remediation: scope jobs to `permissions:` blocks, use OIDC (`google-github-actions/auth` with workload identity) instead of a JSON key, gate deploy on `environment: production` with required reviewers.

**[MEDIUM] G4 — Branch and working-tree divergence**
105 local branches / 48 remote heads, including `arena/*`, `agents/adequate-kite`, `architect-ai`, `architect-ai-only`. Working tree is dirty: 7 modified `functions/*` files + 4 untracked `firebase-debug*.log` on top of `66764a11` ("refactor: update firebase configuration, workflows…"), which itself is unpushed relative to the remote's `pushed_at` 2026-12-10T07:31Z.
Remediation: prune stale branches (`git remote prune origin`), delete arena branches after review, commit or discard the local changes deliberately.

**[MEDIUM] G5 — Open work queue**
- 5 open PRs: all Dependabot `deps-functions` bumps (#191–#195), unmerged.
- 12 open issues, most recent real one: `#196 [COMPLIANCE AGENT] Weekly scan passed — 2026-12-06`.
- No Dependabot security alerts retrievable unauthenticated (API 401) — **unverified**, not "clean".

Remediation: merge/rebase the dependency queue; enable Dependabot security updates (not just version updates).

**[MEDIUM] G6 — History contains secret-shaped material (heuristic, not gitleaks)**
`gitleaks` is not installed, so full-history scanning used `git log -S`:
- `functions/.env` with real `GEMINI_API_KEY` / `PASSKEY_COOKIE_SIGNING_KEY` (see C2) — **real**
- `export GITHUB_TOKEN=ghp_...` placeholders in `INITIAL COMMIT 092326`, `8c13c5499`, later removed — **placeholder, not a live token**
- `/ghp_[a-zA-Z0-9]{36}/` regex added in `bd10666db` — pattern, benign
- `google-cloud-sdk/**` and `.venv/**` service-account-shaped samples — vendor code, benign
- `.env.keys` was never committed (`git log --all -- .env.keys` empty)

Remediation: install `gitleaks` locally/CI and run `gitleaks git --config .gitleaks.toml` to replace heuristics; the `security-scan` workflow already runs gitleaks v3 on push/PR, so enable the check as **required** in the branch ruleset (G1).

---

## Consolidated Remediation Priority

1. **Now:** fix `firestore.rules` (C1), disable anonymous auth, rotate `GEMINI_API_KEY` + `PASSKEY_COOKIE_SIGNING_KEY` (C2).
2. **Now:** protect `main` with a ruleset and require the security-scan check (G1).
3. **This week:** remove App Check fail-open branch (C4); pin third-party Actions to SHAs (G2); purge `firebase-debug*.log` and fix ignore patterns (D1).
4. **This week:** merge Dependabot queue and pin `zod ^4.6.6` (C3).
5. **Next:** history purge for `functions/.env` + `git filter-repo` slimming (C2/D3); dedupe `firebase.json` apphosting (C8) and `* 2.*` workflows (C10); delete `.claude/worktrees` debris (D2).
6. **Ongoing:** daily automation already scheduled (03:00 ET) to repeat this review.

## Verification Evidence

```
node scripts/run-secure-scan.ts   → ✅ SECURE AUTOMATION VERIFIED (16/16 receipts, tamper rejected, fail-closed remediation)
node scripts/verify-plugins.ts    → ✅ PLUGIN REGISTRY VERIFIED (16 vectors, envelope params fixed, contract enforced)
git count-objects -vH             → size-pack 797.78 MiB, 154490 objects, 33 garbage
npm audit --omit=dev (root)       → 21 vulns (1 critical, 6 high)
npm audit --omit=dev (functions)  → 68 vulns (2 critical, 4 high)
curl /repos/.../rulesets          → []
git ls-remote --heads origin      → 48 heads
```
