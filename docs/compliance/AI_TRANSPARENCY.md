# AI Transparency Disclosure

**Standard**: EU AI Act 2026, NIST AI RMF  
**App**: sovereign.nyc — AI Digital Identity Sovereign Restoration  
**Last Updated**: 2026-12-18  

---

## What AI Is Used

Agape Sovereign uses AI in the following ways:

### 1. Sovereign Score
An AI-assisted scoring model that assesses the user’s digital identity exposure across monitored email addresses and data sources. The score is:
- **User-controlled**: users choose what data sources to include.
- **Transparent**: score components are shown in the report UI.
- **Non-binding**: the score is advisory only and does not make automated legal or financial decisions.

### 2. DIFF Scan Analysis
AI assists in classifying findings as:
- **NUKED** — data confirmed removed/suppressed.
- **KNOXED** — data secured/access-controlled.
- **MONITORED** — data being tracked for changes.

Classifications are surfaced to the user and can be manually overridden.

### 3. Architect AI — Local Qwen3.5-4B

The current main-branch Architect runtime is configured for Qwen3.5-4B through a user-controlled local llama.cpp server. The app does not depend on Ollama and must not silently fall back to a cloud model. If the local model is unavailable, AI-assisted actions must report an offline/unavailable state.

The application UI and local gateway must make the runtime address, model identifier and connection state visible to the user. API keys are local runtime credentials and must never be committed or written to application telemetry.

---

## What AI Does NOT Do

- AI does **not** make automated decisions affecting legal rights, credit, employment, or insurance.
- AI does **not** share user data with third-party AI training pipelines.
- AI does **not** retain conversation history beyond the session unless the user explicitly saves it.

---

## Human Oversight

All AI-assisted findings are reviewed by the user before any action is taken. No AI output results in automatic action on the user’s data.

---

## Contact

Questions about AI use: idin@agape.nyc
