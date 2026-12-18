export const LOCAL_LLM_BASE_URL = process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:9931';
export const DEFAULT_MODEL = process.env.ARCHITECT_MODEL || 'qwen3.5-4b-local';

export function buildLocalChatPayload(params: {
  messages: Array<{ role: string; content: string }>;
  stream?: boolean;
  model?: string;
  temperature?: number;
  max_tokens?: number;
}) {
  const { messages, stream = false, model = DEFAULT_MODEL, temperature = 0.35, max_tokens = 1200 } = params;
  return { model, messages, stream, temperature, max_tokens };
}
