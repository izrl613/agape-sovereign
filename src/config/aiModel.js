/**
 * Architect AI local inference configuration.
 * The browser may only connect to loopback services. No cloud fallback.
 */
const env = import.meta.env || {};
export const DEFAULT_MODEL = env.VITE_ARCHITECT_MODEL || "qwen3.5-4b-local";
export const DEFAULT_LOCAL_AI_URL = env.VITE_LOCAL_AI_URL || "http://127.0.0.1:9931";
export const DEFAULT_LOCAL_AI_MODEL = env.VITE_LOCAL_AI_MODEL || DEFAULT_MODEL;
export const LOCAL_AI_KEY_SESSION_KEY = "agape.localAI.apiKey";
export const LOCAL_AI_URL_KEY = "agape.localAI.baseUrl";
export const LOCAL_AI_MODEL_KEY = "agape.localAI.model";

export function getLocalAISettings() {
  const baseUrl = (typeof localStorage !== "undefined" && localStorage.getItem(LOCAL_AI_URL_KEY)) || DEFAULT_LOCAL_AI_URL;
  const model = (typeof localStorage !== "undefined" && localStorage.getItem(LOCAL_AI_MODEL_KEY)) || DEFAULT_LOCAL_AI_MODEL;
  const apiKey = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(LOCAL_AI_KEY_SESSION_KEY) || "" : "";
  return { baseUrl: baseUrl.replace(/\\/$/, ""), model, apiKey };
}

export function saveLocalAISettings({ baseUrl, model, apiKey }) {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(LOCAL_AI_URL_KEY, baseUrl.replace(/\\/$/, ""));
    localStorage.setItem(LOCAL_AI_MODEL_KEY, model);
  }
  if (typeof sessionStorage !== "undefined") {
    if (apiKey) sessionStorage.setItem(LOCAL_AI_KEY_SESSION_KEY, apiKey);
    else sessionStorage.removeItem(LOCAL_AI_KEY_SESSION_KEY);
  }
}

export function assertLoopbackUrl(value) {
  const url = new URL(value);
  const host = url.hostname.toLowerCase();
  if (!["127.0.0.1", "localhost", "[::1]", "::1"].includes(host)) {
    throw new Error("Architect AI accepts local inference endpoints only (localhost / 127.0.0.1 / ::1).");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Local AI endpoint must use HTTP or HTTPS.");
  }
  return url;
}
