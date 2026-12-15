---
name: compliance-reporting
description: "Generate compliance reports and policy documents for the Agape Sovereign platform: PDF reports with SHA-256 integrity digest, Cloud Audit ID, expiry, download URL, 2-year retention, and privacy/terms policy PDFs with SHA256 identity hash."
license: MIT
compatibility: Node 20+ with type stripping; repo checkout required.
metadata:
  author: agape-sovereign
  version: "1.0"
---

# Compliance Reporting

Compliance artifacts are generated from sealed (ciphertext-only) scan data.
The server/admin never sees plaintext identity data.

## Report generation

| Surface | Entry point | Notes |
|---------|-------------|-------|
| Web service | `generateSovereignReport` (`src/services/pdfReportService.ts`) | jsPDF + jsPDF-autotable; returns metadata incl. `sha256Digest`, `cloudAuditId`, `expiresAt`, `downloadUrl` |
| Cloud Function | `generatePolicyDocument` (`functions/src/policyGenerator.ts`) | Privacy/Terms PDFs with a deterministic SHA256 identity hash |

Report metadata includes: `sha256Digest` (PDF integrity), `cloudAuditId`,
`classification` (`KNOXED`/`NUKED`), `totalNuked`, `totalKnoxed`,
`totalMonitored`, `expiresAt` (2-year retention).

## Compliance posture

- **ECRA 2026**, **GDPR**, **CCPA**, **NIST CSF 2.0** (see the `reporting.policy`
  plugin tool / `plugins/reporting`).
- Retention: 2 years.
- Envelope: AES-256-GCM, PBKDF2-SHA-256, 210000 iterations (fixed params,
  see `reporting.params` plugin tool).

## Commands

```bash
# Full scan artifacts (workspace_outputs/) include sealed envelopes + receipts
node scripts/run-secure-scan.ts
```

## Rules

1. Reports are derived from scan results; they carry a SHA-256 digest that
   must be verified before sharing.
2. Deletion requests (GDPR/CCPA) map to removing stored report metadata and
   storage objects.
