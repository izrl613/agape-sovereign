---
name: diff-vector-pipeline
description: "Run the 16-vector DIFF scan pipeline (Scan -> Verify -> Classify -> Encrypt) for the Agape Sovereign platform. Use when asked to scan, run, or verify identity vectors, per-vector SHA-256 receipts, sealed envelopes, or fail-closed remediation plans."
license: MIT
compatibility: Node 20+ with type stripping; repo checkout required.
metadata:
  author: agape-sovereign
  version: "1.0"
---

# DIFF Vector Pipeline

The pipeline is `Scan -> Verify -> Classify -> Encrypt`, executed by the
secure orchestrator in `agents/secure/orchestrator.ts`. Every vector result
carries a SHA-256 receipt, receipts are re-verified after the envelope
round-trip, and remediation is planned but never executed unless an
authenticated transport is supplied.

## Entry points

| Surface | What it gives you |
|---------|-------------------|
| Plugin tools (`vectors.*`, `automation.*`) | Vector registry, probe discovery, scoring, third-party verification API mapping, orchestrated scans |
| MCP server `sovereign-automation` | `list_identity_vectors`, `verify_receipt`, `verify_envelope_metadata`, `get_remediation_plan` |
| CLI | `node scripts/run-secure-scan.ts` (full synthetic scan + tamper checks) |
| Verification | `node scripts/verify-plugins.ts` (plugin registry + contract enforcement) |

## Rules that must hold

1. No fabricated findings: unconfigured vectors report `MONITORED`, never
   `NUKED`/`KNOXED`.
2. A finding without a SHA-256 receipt is a bug.
3. Envelope params are fixed: AES-256-GCM, PBKDF2-SHA-256, 210000 iterations
   (minimum). Callers cannot downgrade.
4. Secrets (passkey/recovery) are validated (min 12 chars, distinct) and are
   never logged or persisted.
5. Remediation is fail-closed: the default transport returns `BLOCKED`.

## Commands

```bash
# Full synthetic scan: 16 vectors, receipt verification, envelope round-trip
node scripts/run-secure-scan.ts

# Plugin registry + contract enforcement (duplicate tool names, PII plugin rules)
node scripts/verify-plugins.ts

# Vector registry via plugin tool
#   vectors.list / vectors.get / vectors.probes / vectors.thirdPartyApis / vectors.score
# Orchestrated scan via plugin tool
#   automation.runScan (requires passkeySecret + recoverySecret)
```

## Output

A scan result contains: per-vector `VectorResult`s (status, findings, score,
receipt), a `verification` block (`receiptsValid`, `checked`, `sealedRoundTrip`),
a sealed `envelope` (ciphertext-only), and `sovereignScore`.
