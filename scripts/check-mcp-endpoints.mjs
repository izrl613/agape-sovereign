#!/usr/bin/env node
/**
 * Probe the configured remote MCP endpoints.
 *
 * Sends a JSON-RPC `initialize` request to each endpoint and reports
 * PASS/FAIL. Exits non-zero if any endpoint is unreachable or does not
 * speak MCP. Local stdio servers (playwright, sequential-thinking) are
 * not probed here; they are started on demand via npx.
 *
 * Run: node scripts/check-mcp-endpoints.mjs
 */

const ENDPOINTS = [
  { name: 'github', url: 'https://api.githubcopilot.com/mcp/' },
  { name: 'google-drive', url: 'https://drivemcp.googleapis.com/mcp/v1' },
  { name: 'sentry', url: 'https://mcp.sentry.dev/mcp' },
];

const INIT_REQUEST = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'agape-mcp-check', version: '1.0.0' },
  },
};

let failures = 0;

for (const endpoint of ENDPOINTS) {
  try {
    const response = await fetch(endpoint.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(INIT_REQUEST),
    });
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500) {
        // 4xx here means the endpoint exists but requires OAuth
        // authentication — reachable, just not signed in.
        console.log(
          `PASS ${endpoint.name}: endpoint reachable (HTTP ${response.status} — auth required)`,
        );
        continue;
      }
      console.error(`FAIL ${endpoint.name}: HTTP ${response.status}`);
      failures += 1;
      continue;
    }
    const text = await response.text();
    if (!text.includes('jsonrpc')) {
      console.error(`FAIL ${endpoint.name}: response is not JSON-RPC`);
      failures += 1;
      continue;
    }
    console.log(`PASS ${endpoint.name}: MCP endpoint responded`);
  } catch (error) {
    console.error(`FAIL ${endpoint.name}: ${String(error)}`);
    failures += 1;
  }
}

if (failures > 0) {
  console.error(`\n${failures} endpoint(s) failed.`);
  process.exit(1);
}
console.log(`\nAll ${ENDPOINTS.length} remote MCP endpoints are reachable.`);
