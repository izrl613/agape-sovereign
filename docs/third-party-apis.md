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

## Per-vector third-party verification integration

The canonical 16-vector registry names logical sources; the third-party
verification registry (`agents/secure/thirdPartyApis.ts`) maps each
source to a public verification API (`integrated`) or marks it
`planned` (no public verification API yet).

| Vector | Source | API | Status | Endpoint |
|---|---|---|---|---|
| V-01 | HIBP | Have I Been Pwned | integrated | https://haveibeenpwned.com/API/v3 |
| V-01 | Dehashed | DeHashed | integrated | https://api.dehashed.com |
| V-01 | XposedOrNot | XposedOrNot | planned | - |
| V-02 | OSINT | OSINT | planned | - |
| V-02 | Meta Graph | Meta Graph API | integrated | https://graph.facebook.com |
| V-02 | X API | X API | integrated | https://api.x.com |
| V-03 | Local Storage | Local Storage | planned | - |
| V-04 | WebAuthn | WebAuthn / FIDO2 | planned | - |
| V-04 | FileVault | FileVault | planned | - |
| V-04 | BitLocker | BitLocker | planned | - |
| V-05 | Tor indices | Tor Project Metrics | integrated | https://metrics.torproject.org |
| V-05 | Telegram leak channels | Telegram leak channels | planned | - |
| V-06 | Optery | Optery | planned | - |
| V-06 | Spokeo | Spokeo | planned | - |
| V-06 | Whitepages | Whitepages | planned | - |
| V-07 | STUN | Public STUN | integrated | https://stun.ripe.fr |
| V-07 | DoH | DNS-over-HTTPS (Cloudflare) | integrated | https://1.1.1.1/dns-query |
| V-08 | Google Drive | Google Drive API | integrated | https://www.googleapis.com/drive |
| V-08 | Dropbox | Dropbox API | integrated | https://api.dropboxapi.com |
| V-08 | iCloud | iCloud | planned | - |
| V-09 | PimEyes | PimEyes | integrated | https://pimeyes.com |
| V-09 | Secure Enclave | Secure Enclave | planned | - |
| V-10 | Etherscan | Etherscan | integrated | https://api.etherscan.io |
| V-10 | Revoke.cash | Revoke.cash | integrated | https://revoke.cash |
| V-11 | mDNS | mDNS | planned | - |
| V-11 | UPnP | UPnP | planned | - |
| V-12 | ExifTool | ExifTool | planned | - |
| V-13 | OS Kernel | OS Kernel | planned | - |
| V-14 | SPI Flash | SPI Flash | planned | - |
| V-14 | Secure Boot | Secure Boot | planned | - |
| V-15 | Equifax | Equifax | planned | - |
| V-15 | Experian | Experian | planned | - |
| V-15 | TransUnion | TransUnion | planned | - |
| V-16 | Optery | Optery | planned | - |
| V-16 | Data Brokers | Data Brokers | planned | - |
