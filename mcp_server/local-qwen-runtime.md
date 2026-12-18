# Local Qwen runtime quick start

1. Install llama.cpp: `brew install llama.cpp`.
2. Start llama-server using the command in `docs/architecture/architect-ai-local-qwen-runtime.md`.
3. Optional MCP adapter (separate terminal):

```bash
LOCAL_LLM_API_KEY='same-secret-as-llama-server' python3 mcp_server/local_qwen_mcp.py
```

4. The local MCP endpoint is `http://127.0.0.1:9932/mcp`; health is `http://127.0.0.1:9932/health`.
5. Configure Architect AI with server `http://127.0.0.1:9931`, model `qwen3.5-4b-local`, and the same local API key.

The browser PWA calls llama.cpp directly for chat. The MCP adapter is available for local agent clients. Neither service should be exposed publicly.
