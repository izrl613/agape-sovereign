# Devin Engineering Playbook — Agape Sovereign

## Mission
Work only in `izrl613/agape-sovereign`, branch from `main`, and deliver reviewable pull requests for the sovereign identity security application.

## Required operating loop
1. Read `AGENTS.md`, `CLAUDE.md`, `docs/compliance/GOVERNANCE.md`, `docs/compliance/ROADMAP.md`, and the relevant module specification before editing.
2. Read the linked GitHub issue and identify acceptance criteria, impacted paths, threat boundaries and test coverage.
3. Create a dedicated branch. Never commit directly to `main`.
4. Make the smallest coherent change. Preserve zero-knowledge boundaries and the local-only Qwen3.5-4B inference requirement.
5. Run relevant frontend/functions/MCP typechecks, unit tests, security tests, build and repository compliance checks.
6. Inspect the final diff for secrets, user data, weakened rules, unpinned actions and unrelated generated files.
7. Open a pull request linked to its issue. Include test commands/results, risks, migration notes and rollback plan.
8. Stop for human review on authentication, encryption, Firebase rules, admin authorization, data retention, provider consent, deployment or production data changes.

## Prohibited
- Never expose, log, copy or sync customer identity data, raw scans, encrypted identity payloads, DEKs, passkeys, recovery secrets or PDF reports into GitHub, Jira, Linear or Notion.
- Never weaken Firestore/Storage rules to make a test pass.
- Never add cloud AI fallback to Architect; unavailable local Qwen must remain an explicit offline state.
- Never mark an issue, milestone, compliance control or deployment complete without evidence.
- Never bypass branch protection, required CI, human review or approval gates.
- Never fabricate historical dates, provider verification, external agent runs or production status.

## Security review checklist
- Authentication, authorization and cross-account isolation.
- Input validation, CSRF, App Check, CORS/origin controls and rate limits.
- Secret management and safe logging.
- AES-256-GCM, PBKDF2 parameters, IV uniqueness, key wrapping and recovery semantics.
- Receipt integrity and SHA256ID provenance.
- Third-party field-level consent, provider retention, user review and status semantics.
- PDF data minimization, page integrity and user-controlled retention/deletion.
- CI permissions, dependency integrity, action pinning and deployment rollback.
