# Architect AI — Local Qwen3.5:4B Runtime

## Decision

Architect AI uses a local llama.cpp server as its inference runtime. The application does not require Ollama, does not silently fall back to cloud AI, and never treats an LLM response as authoritative security evidence.

- Model: Qwen3.5:4B GGUF, Q4_K_M (confirm the exact published GGUF repository/revision before distribution).
- Runtime: llama.cpp `llama-server`.
- Local API: OpenAI-compatible `/v1/chat/completions`.
- Local MCP adapter: `/mcp`, exposing explicit allowlisted tools.
- Bind address: `127.0.0.1` only.
- Default port: `9931`.
- Model ID: `qwen3.5-4b-local`.
- No cloud AI fallback.

## Mac setup

Install the runtime:

```bash
brew install llama.cpp
```

Start it (first run downloads the model; later runs can work offline from the local cache):

```bash
llama-server \
  -hf ggml-org/Qwen3.5-4B-GGUF:Q4_K_M \
  --alias qwen3.5-4b-local \
  --host 127.0.0.1 \
  --port 9931 \
  --api-key 'REPLACE_WITH_A_LONG_RANDOM_LOCAL_SECRET' \
  --cors-origins 'https://sovereign.nyc,http://localhost:5173' \
  --no-cors-credentials
```

Use the same secret in Architect AI's local runtime settings. Store it in session storage only; do not commit it, place it in Vite environment variables, or put it in a URL.

## App settings

- Server: `http://127.0.0.1:9931`
- Model: `qwen3.5-4b-local`
- API key: the secret supplied to `llama-server`.

The frontend client rejects non-loopback hostnames, sends no cookies, disables caching, and has no remote fallback. The API key is held in browser session storage, not local storage.

## MCP

MCP is a tool protocol, not a model runtime. The llama.cpp server owns model weights and inference. The local MCP adapter exposes a small allowlist of Architect AI operations and forwards inference to the local OpenAI-compatible endpoint.

Do not expose the MCP adapter to the public internet. Keep it bound to loopback and use the local API key.

## Security boundaries

1. Qwen produces explanations, summaries, and candidate correlations only.
2. Deterministic services validate provider signatures, breach evidence, account ownership, authorization, SHA-256 integrity, and remediation outcomes.
3. No LLM-generated statement is upgraded to VERIFIED without source evidence and provenance.
4. Raw passwords, OAuth refresh tokens, session cookies, full payment credentials, and private keys must never be included in prompts.
5. Browser-to-loopback requests require exact CORS origins and an API key. A local API key is not a substitute for host-level protection against malicious local software.
6. Do not use the public/cloud MCP deployment for private local inference.
7. When the runtime is unavailable, show a clear unavailable state; never silently send content to a hosted model.

## Offline expectations

The PWA shell and cached static assets can load offline after installation. Qwen inference works offline only after the GGUF model has been downloaded and the local server is running. Provider-based scans, new breach intelligence, account OAuth refresh, and remote threat feeds necessarily require network connectivity.
