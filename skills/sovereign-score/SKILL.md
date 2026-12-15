---
name: sovereign-score
description: "Compute the Sovereign Score (0-100) from vector statuses and classify the identity as KNOXED, NUKED, or MIXED. Use when asked for the privacy health score, sovereignty percentage, or vector-state weighting."
license: MIT
compatibility: Node 20+ with type stripping; repo checkout required.
metadata:
  author: agape-sovereign
  version: "1.0"
---

# Sovereign Score

The Sovereign Score is a Lighthouse-style 0-100 privacy health metric. Two
implementations exist:

| Implementation | Input | Notes |
|----------------|-------|-------|
| `SovereignScore` (`src/lib/sovereignScore.ts`) | `Record<string, VectorStatus>` | Weighted by vector id; unknown vectors fall back to a 0.60/14 default weight |
| `SovereignScoreService` (`src/services/scoreService.ts`) | `Map<string, SovereignState>` | Weighted by category groups (`comm_passkeys`, `comm_email`, `hard_local`, `hard_network`, `fin_identity`, `social_brokers`, `social_deepweb`, `fin_legal`); unknown ids default to 0.05 |

The score is the percentage of total weight held by vectors in the `KNOXED`
state. The overall identity classification derived from the scan is
`KNOXED`, `NUKED`, or `MIXED`.

## Commands

```bash
# Full scan prints the score next to the vector states
node scripts/run-secure-scan.ts

# Plugin tool
#   vectors.score (takes findings) and vectors.list (16 canonical vectors)
```

## Rules

1. Only `KNOXED` vectors contribute weight.
2. Unconfigured vectors are `MONITORED` and contribute nothing.
3. The score never fabricates state: a vector is `KNOXED` only if its probes
   actually reported KNOXED state with a valid receipt.
