# Sovereign Architecture Contract

## Purpose

Agape Sovereign processes sensitive identity and privacy information. This contract defines the minimum architecture required before public release.

## Non-Negotiable Boundaries

- AI inference for sensitive prompts is local-only through a user-controlled Ollama instance. No Gemini, Vertex AI, Google GenAI SDK, Cloud Run AI proxy, or undisclosed third-party fallback may receive such prompts.
- User-visible findings, scores, and reports must derive from user-provided input and documented processing. Seeded scores or demonstration findings are prohibited in the production surface.
- Sensitive operations require authenticated ownership checks. Administrator-only actions must be separately authorized and auditable.
- GitHub Actions may retain code-quality and aggregate pass/fail evidence only. They must never upload customer inputs, generated reports, API credentials, or application logs containing personal data.

## Local AI Boundary

1. The browser sends an AI request only to the app's authenticated local API boundary.
2. That boundary forwards only to the configured local Ollama endpoint.
3. A local service outage returns an offline response. It must not cause a cloud fallback.
4. The boundary check in `scripts/compliance/verify-sovereign-boundaries.mjs` prevents known cloud-AI markers and seeded findings from being released.

## Third-Party Verification Boundary

External verification is an explicit disclosure, not zero-knowledge processing:

1. The provider list supplies the provider name, purpose, privacy-policy link, retention statement, and allowed fields. The calling application must display those details and obtain the user's confirmation for the exact fields before invoking verification; the MCP tool itself is not a consent screen.
2. A registered provider adapter receives only those fields and only when its declared allowlist permits them. Arbitrary URLs and generic proxy requests are prohibited.
3. The provider necessarily receives the selected values in plaintext. Ciphertext cannot be checked by ordinary APIs. Sensitive schema-marked fields are excluded by the active PWA; if any module lacks a compatible configured provider, consent, or passing result, the PDF export is blocked.
4. Provider responses are reduced to a status and static check labels from trusted local configuration. Raw responses, provider references, and request values are not returned or retained by the TPA.
5. A SHA-256 digest and a local HMAC bind the provider result to the run, vector, selected field names, and a keyed commitment to the selected input. The HMAC authenticates the local gateway receipt, not the provider's truthfulness.
6. The PWA revalidates every receipt through the local MCP gateway before on-device PDF generation. The Python PDF agent separately checks the HMAC and keyed input commitment when receipt-backed fields are provided. Both gates block missing, inconclusive, failed, invalid, or tampered receipts.

The local Architect MCP server has a generic HTTPS JSON adapter and adapter registry. No vendor is enabled by default. Compatible APIs are configured through trusted local manifests; OAuth, signed requests, or unusual schemas require a provider-specific adapter. The active PWA report flow prepares fields with local Qwen/Gemma, requires per-module provider and exact-field consent, then revalidates HMAC receipts before generating the PDF. The Python orchestrator also accepts signed receipts and selected verification fields for its separate PDF pipeline.

The current browser helper uses AES-GCM, but derives its key from the Firebase UID and a fixed salt, and falls back to Base64 encoding if Web Crypto fails. That is encrypted storage, but it is not a strong zero-knowledge key arrangement. Do not use that helper as the TPA's production key boundary; verification should wait for the intended user-controlled key flow to be defined and connected.

## Release Evidence

The `Compliance Gate` workflow verifies secrets, dependency vulnerabilities, Firebase rules, privacy signals, build integrity, and the sovereign boundary. Repository administrators must configure branch protection so these required checks pass before code reaches `main` or production.

## Free and Local Capabilities

The repository can use these without a required paid AI provider when they are run by the user:

- Ollama local inference and the Architect MCP server
- Browser/PWA offline behavior and local cache
- Local report generation with jsPDF
- Firebase Emulator Suite for development and security-rule testing
- GitHub Actions public-repository minutes within the account's applicable GitHub allowance

"Free" does not mean unlimited or zero-risk: local models require hardware, storage, and electricity; hosting, Firebase, and GitHub usage may have account-level limits.
