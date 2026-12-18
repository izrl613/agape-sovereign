# Architect AI — Local MCP Gateway

The Agape Sovereign MCP gateway runs on the user's computer at `http://127.0.0.1:3001`. It uses **Qwen3.5-4B through llama.cpp** at `http://127.0.0.1:9931`.

**There is no Ollama dependency, alternate-model fallback, hosted inference, Gemini, or cloud AI fallback.** When Qwen is unavailable, AI requests fail closed with an offline status. The browser Architect client separately uses its on-device knowledge base for basic explanations.

## Quick start (macOS)

```sh
./start.sh
```

The script installs `llama.cpp` with Homebrew if needed, starts Qwen3.5-4B GGUF (Q4_K_M) on loopback, generates a local API key when one is not supplied, and starts this MCP gateway. Copy the displayed API key into Architect AI's **Local API key** setting in the PWA.

For manual startup, run `llama-server` using the setup in `docs/LOCAL_QWEN35_RUNTIME.md`, then:

```sh
npm ci
LOCAL_LLM_BASE_URL=http://127.0.0.1:9931 ARCHITECT_MODEL=qwen3.5-4b-local npm run dev
```

## Endpoints

| Endpoint | Purpose |
|---|---|
| `GET /health` | Gateway and local Qwen status |
| `GET /sse` | MCP SSE stream |
| `POST /message?sessionId=<id>` | MCP JSON-RPC messages |
| `GET /api/third-party/providers/:moduleId` | Local provider disclosure list |
| `POST /api/third-party/validate-architect-output` | Validate user-approved fields through selected provider |
| `POST /api/third-party/validate-receipts` | Revalidate gateway HMAC receipts before PDF |
| `GET /android/health` | Android bridge health |
| `POST /android/ask` | Local Qwen question |
| `POST /android/analyze_vector` | Local vector analysis |
| `POST /android/audit_recommendation` | Local audit recommendation |

## MCP tools

- `ask`
- `analyze_identity_vector`
- `generate_audit_recommendation`
- `explain_security_concept`
- `health_check`
- `list_third_party_providers`
- `validate_architect_output`

## Third-party verification

No provider manifests are enabled by default. A vendor is not a safe identity verifier merely because it has a public API. Add only a reviewed provider adapter and manifest in trusted local configuration. The user must select the provider and approve exact fields and purpose in the PWA before a request is sent.

Approved fields are transmitted to that named provider in plaintext over HTTPS; the gateway discards the raw provider response after parsing and returns a bounded receipt. The receipt HMAC proves that this local gateway issued the receipt; it does not prove that the provider is truthful or that the user owns an account.

Configure:
- `TPA_ALLOWED_HOSTS`: exact comma-separated HTTPS hostnames.
- `TPA_PROVIDERS_JSON`: trusted local provider manifests.
- `TPA_RECEIPT_HMAC_KEY`: random base64url key, at least 32 decoded bytes.
- Provider credentials via named environment variables referenced by each manifest.

Never accept arbitrary URLs or credentials from browser requests. The generic REST adapter enforces HTTPS, exact hostname allowlists, bounded request/response size, timeouts, no redirects, and exact field scopes. Vendor-specific OAuth/signature workflows require a dedicated adapter.

The PWA calls this gateway at `http://127.0.0.1:3001`. The server binds to loopback by default. A hosted PWA can reach a user's loopback gateway only when the browser permits the connection and CORS is configured for the exact app origin.

## Privacy and deployment boundary

- Architect inference and identity-field preparation run only against the loopback Qwen service.
- The MCP gateway rejects non-loopback inference URLs.
- No cloud AI fallback exists.
- Public-provider calls are separate and require field-level consent.
- The PDF is generated in the browser. Saving it to Google Drive is a user-directed upload and is not zero-knowledge storage from Google's perspective.
- The Cloud Run/Docker deployment is not a substitute for the user's local Qwen runtime. Do not configure a remote hosted model endpoint for Architect inference.
