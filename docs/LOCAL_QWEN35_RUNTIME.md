# Architect AI — Local Qwen3.5-4B Runtime

Agape Sovereign's browser application uses a **local-only** Qwen inference path. It does not use Ollama, Gemini, Firebase AI, a hosted model API, or a cloud fallback. If the local model is unavailable, Architect AI responds from its transparent on-device knowledge base.

## Runtime

- Runtime: llama.cpp `llama-server`
- Model: Qwen3.5-4B GGUF, Q4_K_M
- Local URL: `http://127.0.0.1:9931`
- OpenAI-compatible endpoints: `/v1/models` and `/v1/chat/completions`
- Model alias: `qwen3.5-4b-local`

Install the runtime on macOS:

```sh
brew install llama.cpp
```

Start the server. Replace the origin list only with the exact origins from which you use the PWA:

```sh
llama-server \
  -hf ggml-org/Qwen3.5-4B-GGUF:Q4_K_M \
  --alias qwen3.5-4b-local \
  --host 127.0.0.1 \
  --port 9931 \
  --api-key 'REPLACE-WITH-A-LOCAL-SECRET' \
  --cors-origins 'https://sovereign.nyc,https://agape-sovereign.web.app,https://agape-sovereign.firebaseapp.com,http://localhost:5173' \
  --no-cors-credentials
```

Do not expose this server on `0.0.0.0`, a public IP, or a reverse proxy. Keep it bound to loopback. Use a unique local API key; do not commit it to Git.

## Configure the PWA

Open Architect AI in Agape Sovereign and set:

- Server URL: `http://127.0.0.1:9931`
- Model ID: `qwen3.5-4b-local`
- API key: the same value passed to `llama-server`

The PWA persists the loopback URL and model ID in browser local storage. The API key is held in session storage only. The UI's **Save & Test Local Qwen** action probes `/v1/models`.

## Encryption key boundary

The current data-encryption key (DEK) is randomly generated in the browser and wrapped twice: by a local non-extractable AES-GCM CryptoKey persisted in IndexedDB, and by a one-time recovery code. The Firestore field name `passkeyWrap` is retained for backwards compatibility; its current v3 payload is a **device-local wrap**, not a WebAuthn PRF key. WebAuthn passkeys authenticate the account but are not yet used as the cryptographic key-derivation primitive. Legacy v1/v2 wraps are upgraded to v3 after a successful unlock. This provides server-blind encryption at rest, but same-origin XSS can still invoke a stored CryptoKey; a WebAuthn PRF integration and independent security review remain production-hardening work.

## Privacy behavior

- The client rejects non-loopback AI endpoints.
- The model receives user prompts and the limited receipt summary needed for the answer.
- The identity-field preparation step sends its selected non-sensitive values only to the local loopback model. Sensitive fields are filtered before that step.
- If Qwen is unavailable, the app uses the on-device knowledge base. It never sends prompts or receipts to a hosted AI service.
- Third-party validation is a separate workflow. Only fields the user explicitly selects and consents to are sent to the named public provider; those providers receive those selected values in plaintext over HTTPS.
- PDF generation occurs in the browser. A user-initiated Google Drive save sends the generated PDF to that user's Drive and is not a zero-knowledge storage operation from the perspective of Google.

## Troubleshooting

1. Confirm `llama-server` is listening on `127.0.0.1:9931`.
2. Confirm `curl http://127.0.0.1:9931/v1/models` returns the model list (add the bearer token if enabled).
3. Confirm the server's CORS origin list includes the exact browser origin, including scheme and port.
4. Confirm the model alias in the UI exactly matches `qwen3.5-4b-local`.
5. If the local model is down, the UI should report it as offline and continue with the local knowledge base only.

This integration does not make a remote hosted PWA itself fully offline: the app shell and locally stored encrypted receipts can work offline, but local inference requires the user's computer to be running the loopback model server.
