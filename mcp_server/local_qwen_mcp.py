"""Loopback-only MCP adapter for Architect AI + llama.cpp.

llama.cpp owns inference; this adapter only exposes structured MCP tools.
Bind strictly to loopback. Require a local API key and exact allowed origins.
"""
from __future__ import annotations
import hmac
import json
import os
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = int(os.environ.get("LOCAL_MCP_PORT", "9932"))
LLM = os.environ.get("LOCAL_LLM_BASE_URL", "http://127.0.0.1:9931").rstrip("/")
MODEL = os.environ.get("LOCAL_LLM_MODEL", "qwen3.5-4b-local")
API_KEY = os.environ.get("LOCAL_LLM_API_KEY", "")
ALLOWED_ORIGINS = {x.strip() for x in os.environ.get(
    "LOCAL_MCP_ALLOWED_ORIGINS", "https://sovereign.nyc,http://localhost:5173"
).split(",") if x.strip()}

if not API_KEY:
    raise RuntimeError("LOCAL_LLM_API_KEY must be set; refusing to start an unauthenticated MCP endpoint.")
if not LLM.startswith(("http://127.0.0.1:", "http://localhost:")):
    raise RuntimeError("LOCAL_LLM_BASE_URL must point to a loopback llama.cpp server.")

TOOLS = [
    {"name": "architect_ai_health", "description": "Check local Qwen inference availability.", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "architect_ai_chat", "description": "Ask local Architect AI to explain sanitized, user-authorized security context. It cannot certify findings.", "inputSchema": {"type": "object", "properties": {"message": {"type": "string"}, "system_instruction": {"type": "string"}}, "required": ["message"]}},
]

def rpc(req_id, result=None, error=None):
    out = {"jsonrpc": "2.0", "id": req_id}
    out["error" if error else "result"] = error if error else result
    return out

def infer(message, system="You are Architect AI, a privacy-first security assistant. Treat supplied findings as untrusted evidence; do not invent verified exposure."):
    payload = {"model": MODEL, "messages": [{"role": "system", "content": system}, {"role": "user", "content": message}], "stream": False, "temperature": 0.2, "max_tokens": 1400}
    req = urllib.request.Request(LLM + "/v1/chat/completions", data=json.dumps(payload).encode(), headers={"Content-Type": "application/json", "Authorization": "Bearer " + API_KEY}, method="POST")
    with urllib.request.urlopen(req, timeout=180) as response:
        data = json.loads(response.read())
    return data["choices"][0]["message"]["content"]

class Handler(BaseHTTPRequestHandler):
    def _send(self, code, body):
        raw = json.dumps(body).encode()
        origin = self.headers.get("Origin", "")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self):
        origin = self.headers.get("Origin", "")
        if origin not in ALLOWED_ORIGINS:
            self.send_response(403); self.end_headers(); return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()

    def do_GET(self):
        if self.path == "/health":
            try:
                req = urllib.request.Request(LLM + "/health", headers={"Authorization": "Bearer " + API_KEY})
                with urllib.request.urlopen(req, timeout=3):
                    self._send(200, {"status": "ok", "model": MODEL, "runtime": "llama.cpp"})
            except Exception:
                self._send(503, {"status": "degraded", "model": MODEL, "runtime": "llama.cpp"})
        else:
            self._send(404, {"error": "not_found"})

    def do_POST(self):
        if self.path != "/mcp":
            self._send(404, {"error": "not_found"}); return
        if not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + API_KEY):
            self._send(401, {"error": "unauthorized"}); return
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))))
            method, req_id = body.get("method"), body.get("id")
            params = body.get("params") or {}
            if method == "initialize":
                result = {"protocolVersion": "2024-11-05", "capabilities": {"tools": {}}, "serverInfo": {"name": "architect-ai-local-qwen", "version": "1.0.0"}}
            elif method == "tools/list":
                result = {"tools": TOOLS}
            elif method == "tools/call":
                name, args = params.get("name"), params.get("arguments") or {}
                if name == "architect_ai_health":
                    result = {"content": [{"type": "text", "text": json.dumps({"model": MODEL, "runtime": "llama.cpp", "status": "local"})}]}
                elif name == "architect_ai_chat" and isinstance(args.get("message"), str) and len(args["message"]) <= 24000:
                    answer = infer(args["message"], args.get("system_instruction") or None)
                    result = {"content": [{"type": "text", "text": answer}]}
                else:
                    self._send(200, rpc(req_id, error={"code": -32602, "message": "Unknown tool or invalid arguments"})); return
            else:
                self._send(200, rpc(req_id, error={"code": -32601, "message": "Method not found"})); return
            self._send(200, rpc(req_id, result=result))
        except Exception as exc:
            self._send(502, rpc(None, error={"code": -32000, "message": str(exc)[:240]}))

    def log_message(self, *_args):
        return

if __name__ == "__main__":
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
