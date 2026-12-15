# Third-Party APIs & MCP Servers

This catalog lists the MCP servers and third-party APIs wired into the
Agape Sovereign platform (an industry-standard, AI Identity First web app).
MCP registration lives in `.mcp.json` (Claude Code / Cursor) and
`opencode.json` (OpenCode).

## MCP servers

| Service | Config | Auth | Purpose in the app |
|---------|--------|------|--------------------|
| `sovereign-automation` | Local HTTP: `http://127.0.0.1:8091/` | `X-API-Key: ${MCP_API_KEY}` or Firebase ID token | Blind secure automation layer: health, canonical 16-vector metadata, receipt verification, envelope metadata validation, fail-closed remediation plans. Never accepts PII or secrets. |
| `firebase-tools` | Local stdio: `npx -y firebase-tools@14.15.2 experimental:mcp` | Firebase CLI login | Firebase project management (hosting, functions, firestore, auth config). |
| `data-lineage-mcp` | Remote: `https://datalineage.googleapis.com/mcp` | OAuth | Data lineage for pipeline artifacts. |
| `bigquery-mcp` | Remote: `https://bigquery.googleapis.com/mcp` | OAuth | BigQuery queries (e.g., compliance/audit analytics). |
| `agent-platform-mcp` | Remote: `https://aiplatform.googleapis.com/mcp/generate` | OAuth | Vertex AI (Gemini) access. |
| `github` | Remote: `https://api.githubcopilot.com/mcp/` | OAuth | Repo, issue, PR, and workflow work (CI, code review, automations). |
| `google-drive` | Remote: `https://drivemcp.googleapis.com/mcp/v1` | OAuth | Google Drive file access. |
| `sentry` | Remote: `https://mcp.sentry.dev/mcp` | OAuth | Error tracking and issue triage. |
| `playwright` | Local stdio: `npx -y @playwright/mcp@latest` | none | Browser automation (web app flows, screenshots, DOM inspection). |
| `sequential-thinking` | Local stdio: `npx -y @modelcontextprotocol/server-sequential-thinking` | none | Structured reasoning for complex scan/remediation tasks. |

## Remote endpoint health automation

`.github/workflows/mcp-servers.yml` runs daily (cron `0 4 * * *`) and on
demand, probing the remote MCP endpoints (github, google-drive, sentry) with
a JSON-RPC `initialize` request. The probe script is
`scripts/check-mcp-endpoints.mjs`.

## Third-party APIs (beyond MCP)

| API | Used for | Integration |
|-----|----------|-------------|
| Google Gemini API | Architect AI chat, privacy guidance, AI analysis | `@google/genai` / Genkit server-side; 60 RPM free-tier cap |
| Firebase (Auth, Firestore, Storage, Hosting, Functions, Remote Config, App Check) | Identity, DIFF scans, reports, passkeys | Firebase free-tier; WebAuthn/FIDO2 passkeys + Google OAuth |
| Google Cloud MCP servers (BigQuery, DataLineage, Vertex AI) | Data/analytics | Remote MCP (`bigquery-mcp`, `data-lineage-mcp`, `agent-platform-mcp`) |
| jsPDF / jsPDF-autotable | Compliance PDF reports | `src/services/pdfReportService.ts`, `functions/src/policyGenerator.ts` |

## Security notes

- Remote servers (github, google-drive, sentry, bigquery, etc.) authenticate
  via OAuth; do not inline API keys.
- `sovereign-automation` is deliberately blind: it rejects payloads
  containing `passkey`, `recovery`, `dek`, `ssn`, `password`, `private_key`,
  `api_key`, `secret`, `mnemonic`, or `seed`.
- Local stdio servers (playwright, sequential-thinking) are dev-only tools
  and never receive identity data.
