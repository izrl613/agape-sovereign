import {
  assertLoopbackUrl,
  getLocalAISettings,
  saveLocalAISettings,
} from "../config/aiModel.js";

export interface AIResponse {
  text: string;
  offline?: boolean;
  model?: string;
}

export interface LocalStatus {
  online: boolean;
  port: number;
  modelName: string;
  usage: string;
  costModel: string;
  activeEndpoint?: string;
  error?: string;
}

export { getLocalAISettings, saveLocalAISettings };

async function localFetch(path: string, init: RequestInit = {}, timeoutMs = 8000) {
  const settings = getLocalAISettings();
  const base = assertLoopbackUrl(settings.baseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(new URL(path.replace(/^\//, ""), base.toString() + "/"), {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(settings.apiKey ? { Authorization: `Bearer ${settings.apiKey}` } : {}),
        ...(init.headers || {}),
      },
      cache: "no-store",
      credentials: "omit",
      mode: "cors",
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Local AI returned HTTP ${response.status}${detail ? `: ${detail.slice(0, 240)}` : ""}`);
    }
    return response;
  } finally {
    clearTimeout(timer);
  }
}

export async function getLocalAIStatus(): Promise<LocalStatus> {
  const settings = getLocalAISettings();
  try {
    const response = await localFetch("/health", { method: "GET" }, 3500);
    const health = await response.json();
    const modelResponse = await localFetch("/v1/models", { method: "GET" }, 3500).catch(() => null);
    const modelData = modelResponse ? await modelResponse.json() : null;
    const modelName = modelData?.data?.[0]?.id || health?.model || settings.model;
    return {
      online: health?.status === "ok" || health?.ok === true,
      port: Number(new URL(settings.baseUrl).port || 80),
      modelName,
      usage: "Local inference · no cloud tokens",
      costModel: "On-device · no external AI billing",
      activeEndpoint: settings.baseUrl,
    };
  } catch (error) {
    return {
      online: false,
      port: Number(new URL(settings.baseUrl).port || 80),
      modelName: settings.model,
      usage: "Local runtime unavailable",
      costModel: "No cloud fallback",
      activeEndpoint: settings.baseUrl,
      error: error instanceof Error ? error.message : "Local runtime unavailable",
    };
  }
}

export async function testLocalAIConnection() {
  const status = await getLocalAIStatus();
  if (!status.online) throw new Error(status.error || "Qwen local runtime is unavailable.");
  return status;
}

export async function chatComplete(
  prompt: string,
  systemInstruction?: string,
  jsonMode = false,
  history: { role: string; content: string }[] = [],
): Promise<AIResponse> {
  const settings = getLocalAISettings();
  const messages = [
    ...(systemInstruction ? [{ role: "system", content: systemInstruction }] : []),
    ...history.slice(-20).map((message) => ({
      role: message.role === "model" ? "assistant" : message.role,
      content: message.content,
    })),
    { role: "user", content: prompt },
  ];
  try {
    const response = await localFetch("/v1/chat/completions", {
      method: "POST",
      body: JSON.stringify({
        model: settings.model,
        messages,
        temperature: 0.2,
        max_tokens: 1400,
        stream: false,
        ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
    }, 180000);
    const data = await response.json();
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) throw new Error("Local model returned an empty response.");
    return { text, offline: false, model: data.model || settings.model };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Local Qwen runtime unavailable.";
    return {
      text: `[ARCHITECT AI — LOCAL MODEL UNAVAILABLE] ${message} Start the Qwen3.5:4B llama.cpp runtime and test the local connection. No question or identity data was sent to a cloud AI service.`,
      offline: true,
      model: settings.model,
    };
  }
}

export async function* chatStream(
  prompt: string,
  systemInstruction?: string,
  history: { role: "user" | "model"; text: string }[] = [],
): AsyncGenerator<{ text: string }> {
  const result = await chatComplete(prompt, systemInstruction, false, history.map((item) => ({
    role: item.role,
    content: item.text,
  })));
  for (const chunk of result.text.split(/(\\s+)/)) {
    if (chunk) yield { text: chunk };
  }
}

export async function askPrivacySecurity(userQuestion: string, contextData?: string): Promise<AIResponse> {
  return chatComplete(userQuestion, contextData);
}

/** Structured MCP calls must use a registered tool endpoint, never prompt-injection simulation. */
export async function callMCPTool(toolName: string, args: Record<string, unknown>) {
  const allowed = new Set(["architect_ai_chat", "architect_ai_health"]);
  if (!allowed.has(toolName)) throw new Error(`MCP tool not allowlisted: ${toolName}`);
  try {
    const settings = getLocalAISettings();
    const mcpUrl = assertLoopbackUrl(settings.baseUrl);
    mcpUrl.port = "9932";
    mcpUrl.pathname = "/mcp";
    const response = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: crypto.randomUUID(),
        method: "tools/call",
        params: { name: toolName, arguments: args },
      }),
      cache: "no-store",
      credentials: "omit",
      mode: "cors",
      signal: AbortSignal.timeout(180000),
    });
    if (!response.ok) throw new Error(`Local MCP returned HTTP ${response.status}`);
    const data = await response.json();
    if (data.error) throw new Error(data.error.message || "MCP tool call failed.");
    const content = data.result?.content || [];
    return { result: content.map((item: { text?: string }) => item.text || "").join("\\n"), offline: false };
  } catch (error) {
    return { result: error instanceof Error ? error.message : "Local MCP unavailable.", offline: true };
  }
}
