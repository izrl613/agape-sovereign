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

1. The selected provider and purpose are shown to the user, who grants consent for a named set of fields.
2. A registered provider adapter receives only those fields and only when its declared allowlist permits them. Arbitrary URLs and generic proxy requests are prohibited.
3. The provider necessarily receives the selected values in plaintext. Providers that cannot meet this disclosure model must not be used; local checks are the fallback.
4. Provider responses are reduced to a status, bounded check labels, and an opaque provider reference. Request values and raw provider responses are not logged or retained by the TPA.
5. The verification receipt is encrypted at the user-controlled boundary before Architect AI stores it. The encryption key must never be sent to the provider, Architect AI, or the backend.
6. PDF generation receives validated fields and findings only after the user-authorized local decrypt step. Its input contract is `briefing`, `mapped_fields`, `validation_warnings`, and `validation_errors` as defined by `agents/pdf_generation_agent.py`.

The current `agents/third-party-agent.ts` accepts the encrypted module value and defines local decrypt/encrypt ports plus consent, allowlist, minimization, and receipt handling. No provider adapters are registered yet, and the existing HTTP vector endpoint cannot supply those in-process crypto ports. Until the local bridge and provider adapters exist, verification must fail closed; this interface alone is not a production-ready provider integration. The existing Python PDF agent is a separate pipeline and is not yet wired to Architect AI's packet store.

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
