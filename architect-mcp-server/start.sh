#!/usr/bin/env bash
# Start local Qwen3.5-4B via llama.cpp, then start the Agape MCP gateway.
# No Ollama, LM Studio, hosted inference, or cloud fallback.

set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
if [[ -f "$SCRIPT_DIR/.env.local" ]]; then set -a; source "$SCRIPT_DIR/.env.local"; set +a; fi
MODEL_ALIAS="qwen3.5-4b-local"
LLM_HOST="127.0.0.1"
LLM_PORT="9931"
MCP_PORT="${ARCHITECT_MCP_PORT:-3001}"
CORS_ORIGINS="${LOCAL_LLM_CORS_ORIGINS:-https://sovereign.nyc,https://www.sovereign.nyc,https://agape-sovereign.web.app,https://agape-sovereign.firebaseapp.com,http://localhost:5173}"

if ! command -v llama-server >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo "Installing llama.cpp..."
    brew install llama.cpp
  else
    echo "llama-server not found. Install llama.cpp and retry."
    exit 1
  fi
fi

if [[ -z "${LOCAL_LLM_API_KEY:-}" ]]; then
  LOCAL_LLM_API_KEY="$(openssl rand -hex 24)"
  export LOCAL_LLM_API_KEY
  echo "Generated a session-local Qwen API key. Enter this value in Architect AI settings:"
  echo "$LOCAL_LLM_API_KEY"
fi

if ! curl -fsS "http://${LLM_HOST}:${LLM_PORT}/v1/models" -H "Authorization: Bearer ${LOCAL_LLM_API_KEY}" >/dev/null 2>&1; then
  echo "Starting Qwen3.5-4B GGUF through llama.cpp (first launch downloads the model)..."
  llama-server \
    -hf ggml-org/Qwen3.5-4B-GGUF:Q4_K_M \
    --alias "$MODEL_ALIAS" \
    --host "$LLM_HOST" \
    --port "$LLM_PORT" \
    --api-key "$LOCAL_LLM_API_KEY" \
    --cors-origins "$CORS_ORIGINS" \
    --no-cors-credentials \
    > "${TMPDIR:-/tmp}/agape-qwen35-llama-server.log" 2>&1 &
  LLAMA_PID=$!
  trap 'kill "$LLAMA_PID" 2>/dev/null || true' EXIT
  READY=0
  for _ in $(seq 1 60); do
    if curl -fsS "http://${LLM_HOST}:${LLM_PORT}/v1/models" -H "Authorization: Bearer ${LOCAL_LLM_API_KEY}" >/dev/null 2>&1; then
      READY=1
      break
    fi
    sleep 2
  done
  if [[ "$READY" != "1" ]]; then
    echo "Qwen server did not become ready. See ${TMPDIR:-/tmp}/agape-qwen35-llama-server.log"
    exit 1
  fi
fi

export LOCAL_LLM_BASE_URL="http://${LLM_HOST}:${LLM_PORT}"
export ARCHITECT_MODEL="$MODEL_ALIAS"
if [[ -z "${TPA_RECEIPT_HMAC_KEY:-}" ]]; then
  TPA_RECEIPT_HMAC_KEY="$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')"
  export TPA_RECEIPT_HMAC_KEY
fi

if [[ ! -d "$SCRIPT_DIR/node_modules" ]]; then
  (cd "$SCRIPT_DIR" && npm ci)
fi

echo "Architect MCP gateway: http://127.0.0.1:${MCP_PORT}"
echo "Local Qwen endpoint: ${LOCAL_LLM_BASE_URL}"
echo "Third-party provider manifests are disabled unless TPA_PROVIDERS_JSON is configured."
cd "$SCRIPT_DIR"
npm run dev
