# Architect AI — MCP Server

Local MCP (Model Context Protocol) server that wraps **gemma4:e4b via Ollama** for the Agape Sovereign platform — both the PWA and the Android app (`com.agape.sovereign.ai`).
Runs on `http://127.0.0.1:3001`. Local inference stays on-device. Optional verification tools make explicit outbound calls to user-selected providers.

## Quick Start

```bash
# One command (handles Ollama + model + deps):
./start.sh

# Or manually:
ollama serve &          # terminal 1
npm install
npm run dev             # terminal 2 — listens on :3001
```

## Endpoints

### PWA (SSE/MCP)

| Endpoint | Purpose |
|---|---|
| `GET /health` | Server + Ollama liveness check |
| `GET /sse` | MCP SSE stream (connect here first) |
| `POST /message?sessionId=<id>` | MCP JSON-RPC messages |

### Android REST bridge

Plain HTTP POST endpoints — consumed by `ArchitectMcpClient.kt` via OkHttp.  
Android emulator reaches the host at `http://10.0.2.2:3001`.

| Endpoint | Method | Purpose |
|---|---|---|
| `/android/health` | GET | Health + Ollama status |
| `/android/ask` | POST | General AI question `{ question, context? }` |
| `/android/analyze_vector` | POST | Identity vector analysis `{ vector_id, vector_name, raw_data, sovereign_score? }` |
| `/android/audit_recommendation` | POST | Audit finding fix `{ finding, severity, affected_vectors }` |

## MCP Tools

| Tool | Description |
|---|---|
| `ask` | General privacy/security question |
| `analyze_identity_vector` | Deep NUKED/KNOXED analysis of a V-01–V-16 vector |
| `generate_audit_recommendation` | DIFF report section generator |
| `explain_security_concept` | Plain-language concept explainer |
| `health_check` | End-to-end model ping |
| `list_third_party_providers` | List locally configured connectors and their field scopes; sends no user data |
| `validate_architect_output` | Verify processed Architect fields with a selected provider, validate the receipt, and gate PDF handoff |

## Third-party verification adapters

The TPA runs after Architect produces structured fields. The user selects an installed provider and explicitly approves the exact fields and purpose. The provider receives those selected values in plaintext for verification; ciphertext itself cannot be validated by ordinary APIs. The local model and local TPA do not log the values. The returned receipt contains a status, bounded static check labels, a SHA-256 integrity digest, and an HMAC signature from the local gateway. A second local integrity and signature check must pass before the tool reports `pdf_handoff_ready: true`. The HMAC authenticates the local gateway's receipt, not the provider's truthfulness.

There is no universal vendor API. The built-in `RestJsonProviderAdapter` covers HTTPS JSON APIs with a compatible request and response shape. APIs that use OAuth token refresh, signed requests, non-JSON payloads, or vendor-specific request schemas need a small `ProviderAdapter` implementation. Register adapters in trusted local code; never accept API URLs or credentials from the MCP tool request.

Configure HTTPS hosts and provider manifests in the local process environment. Credentials are referenced by environment-variable name and must not be stored in source control:

```sh
TPA_ALLOWED_HOSTS=api.example.test
TPA_PROVIDERS_JSON='[{"id":"example-check","label":"Example Check","description":"Checks email syntax and domain","privacyPolicyUrl":"https://example.test/privacy","dataRetention":"Provider retention terms reviewed by the app owner","modules":["communication"],"allowedFields":["email"],"endpoint":"https://api.example.test/v1/verify","bearerTokenEnv":"EXAMPLE_CHECK_TOKEN","requestFields":{"email":"email"},"responseStatusPath":"result.valid","verifiedValues":[true],"notVerifiedValues":[false],"responseChecksPath":"result.checks","checkLabels":{"syntax":"Email syntax check","domain":"Email domain check"}}]'
EXAMPLE_CHECK_TOKEN=configure-locally
# Generate one shared key and configure it in both the MCP gateway and the local PDF process:
export TPA_RECEIPT_HMAC_KEY="$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')"
```

The `TPA_RECEIPT_HMAC_KEY` value must be the same base64url-encoded random key (at least 32 decoded bytes) in the MCP process and the Python PDF process. Keep it in a local secret manager or environment file excluded from source control. If it is missing or invalid, external verification fails closed before sending data to a vendor and the PDF process rejects attached receipts.

`requestFields` maps provider field names to Architect field names. The generic connector sends only the selected values as `{"data":{...}}`, rejects redirects, requires an exact HTTPS hostname allowlist, bounds time and response size, and discards raw vendor responses after parsing. Review each provider's terms, scopes, retention, and actual verification capability before enabling it. A public API is not automatically suitable for identity verification.

The PDF gate remains fail-closed when a provider returns `not_verified` or `inconclusive`. `pdf_handoff_ready` is a gate result. Pass the returned receipt, same `run_id`, and `third_party_verified_fields` to `OrchestratorAgent.run(..., third_party_receipts=receipts, require_third_party_validation=True, run_id=run_id)`; the Python PDF agent rechecks receipt schema, digest, HMAC signature, status, run binding, and the keyed input commitment before rendering. The active PWA consent screen shows provider name, exact fields and values, purpose, privacy-policy link, and retention disclosure before the call. No vendor manifests are enabled by default.

## PWA Integration

The active PWA report flow is in `frontend/components/ReportView.tsx` and
`frontend/components/ThirdPartyValidationConsent.tsx`. It unlocks and decrypts
the latest receipt values in the browser, excludes schema-marked sensitive
fields, sends the remaining fields only to local Qwen/Gemma for preparation,
then asks the user to choose a provider and exact fields for each module. The
browser calls `GET /api/third-party/providers/:moduleId`,
`POST /api/third-party/validate-architect-output`, and finally
`POST /api/third-party/validate-receipts` on the local MCP gateway. The PDF is
blocked on missing providers, consent, a non-verified result, or an invalid
gateway HMAC. The PDF includes provider and privacy disclosures, field names,
status, checks, and a keyed input commitment; it does not include selected
plaintext values.

Set `VITE_ARCHITECT_MCP_URL=http://127.0.0.1:3001` for local development or the
user's trusted local gateway URL in a self-hosted deployment. The gateway must
remain local/loopback and its CORS allowlist must explicitly include the PWA
origin. A hosted PWA cannot reach a user's loopback gateway unless the browser
and local network setup permit that connection. The pipeline PDF shortcut now
routes through the same Report export consent flow.

```typescript
import { ArchitectMCPClient } from '@/lib/ArchitectMCPClient';

// Health check (no SSE connection needed)
const status = await ArchitectMCPClient.checkHealth();

// Ask a question
const client = ArchitectMCPClient.getInstance();
const result = await client.ask("Is passkey safer than a password manager?");
console.log(result.text);

// Analyze a vector
const analysis = await client.analyzeVector({
  vectorId: 'V-07',
  vectorName: 'Password Vault Analysis',
  rawData: '14 weak passwords detected, 3 reused across sites',
  sovereignScore: 42,
});
```

## Offline Architecture

```
PWA (browser, localhost:5173 or installed PWA)
  └─► ArchitectMCPClient.ts  (SSE + POST JSON-RPC)
        └─► architect-mcp-server (:3001)   ← this package
              └─► Ollama (:11434) — gemma4:e4b (9.6 GB, local)

Android app (com.agape.sovereign.ai)
  └─► ArchitectMcpClient.kt  (OkHttp REST, /android/* endpoints)
        └─► architect-mcp-server (:3001, reached via 10.0.2.2 on emulator)
              └─► Ollama (:11434) — gemma4:e4b (runs on host)
```

The service worker (`frontend/public/sw.js`) passes all `127.0.0.1:3001` and `127.0.0.1:11434` traffic directly to the network — no caching interference.  
Local inference works without internet as long as Ollama + this server are running. Third-party verification is optional and requires internet access.

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `ARCHITECT_MCP_PORT` | `3001` | Port for this server |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Ollama endpoint |
| `ARCHITECT_MODEL` | `gemma4:e4b` | Model to use |
| `TPA_ALLOWED_HOSTS` | empty | Exact comma-separated HTTPS hostnames that configured providers may contact |
| `TPA_PROVIDERS_JSON` | `[]` | Trusted local provider manifests for REST/JSON connectors |

## Cline / Antigravity IDE

Add to your Cline MCP config (`~/.cline/mcp_settings.json`):

```json
{
  "mcpServers": {
    "architect-ai": {
      "command": "node",
      "args": ["/Users/aarondavid/Documents/agape-sovereign/architect-mcp-server/dist/index.js"],
      "env": {
        "ARCHITECT_MCP_PORT": "3001"
      }
    }
  }
}
```

Or use SSE transport in Antigravity IDE pointing to `http://127.0.0.1:3001/sse`.
