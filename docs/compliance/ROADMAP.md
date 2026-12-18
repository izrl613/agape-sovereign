# Agape AI Compliance Roadmap (Implementation)

This repository follows a security-first build order:

1. **Foundation (Governance + Guardrails)**
   - Repo hygiene: PR templates, issue templates, CI compliance gates
   - Firebase security defaults: deny-by-default rules, least privilege
   - Secrets discipline: no committed credentials or API keys

2. **Stage 1 — Data Collection Front-End**
   - Module specs live in `docs/compliance/modules/`
   - Data minimization: ephemeral by default unless user explicitly saves
   - No external transmission of user-provided sensitive data without explicit consent

3. **Stage 2 — Analysis Core**
   - Classify findings as **NUKED** or **KNOXED** (optionally **MONITORED**)
   - Maintain a transparent **Sovereign Score** model and logging

4. **Stage 3 — Reporting + Infrastructure**
   - Lighthouse-style PDF export
   - Admin portal lockdown: passkey-only for `idin@agape.nyc` / `agape@sovereign.nyc`
   - Audit logs with immutable write patterns

5. **Stage 4 — Local-Only AI Cutover**
   - Route Architect AI requests only to the user-controlled local Qwen3.5-4B runtime through llama.cpp. No Ollama dependency and no cloud-AI fallback.
   - Remove Gemini, Vertex AI, Google GenAI SDK, Cloud Run AI proxies, and all cloud-AI fallback paths from the production application.
   - Treat AI service unavailability as an offline state; do not silently transmit a prompt to another provider.
   - Require an authenticated, rate-limited server boundary for sensitive AI-assisted actions.

6. **Stage 5 — Evidence and Release Controls**
   - Run the sovereign boundary check, secret scan, rules validation, dependency audit, type check, and production build for every pull request and push to `main`.
   - Record only aggregate CI evidence in GitHub Actions. Do not upload prompts, identity findings, reports, logs, or customer documents as artifacts.
   - Block release until the local-only AI boundary and real-data checks pass.

## Current Release Blockers

- Retrospective documentation and legacy modules may still mention Gemini, Vertex, Gemma or Ollama; verify that production request paths are disconnected and that no cloud fallback remains. The current main-branch Architect path is local Qwen3.5-4B via llama.cpp.
- The compliance evidence workflow exists, but branch protection must require its checks before deployment.
- The app must prove all findings and scores are sourced from real user-authorized scans and must distinguish demo fixtures from production data before public release.

## Working Rules (Non-Negotiables)

- **Zero-knowledge posture**: user data access is restricted to the authenticated user.
- **Least privilege**: admin access only for the two admin emails above.
- **No secret sprawl**: never commit `.env`, service account keys, or private credentials.


## Historical baseline and operational roadmap

The retrospective reporting window begins **2025-12-15**. The existing project register records initiation on **2025-12-20**; do not rewrite either date or backdate commits/issues.

See [RETROSPECTIVE_ROADMAP_2025-12-15.md](./RETROSPECTIVE_ROADMAP_2025-12-15.md) for the evidence-led control register, limitations, phased remediation plan, cross-system data contract and acceptance criteria.

Current architecture correction: Architect AI is configured for local Qwen3.5-4B via llama.cpp. Older documents that mention Ollama, Gemma, Gemini or Vertex must be treated as historical/legacy references until each production code path is checked. No cloud AI fallback is permitted.
