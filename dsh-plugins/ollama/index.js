/**
 * Local Ollama provider for DeepSeek Harness.
 *
 * Registers the `ollama` route on the harness LLM service, talks to Ollama's
 * native `/api/chat` stream, lists every model installed on the local server,
 * and lets the plugin configuration add or override custom model entries.
 *
 * This bundle intentionally imports nothing from `@deepseek-ai/*`: a linked
 * workspace bundle resolves its imports from the workspace, while the shipped
 * DSH packages live inside the application archive. Using only Node built-ins
 * keeps the plugin loadable from any profile.
 */
import { randomUUID } from 'node:crypto'

const PROVIDER = 'ollama'
const DISPLAY_NAME = 'Ollama'
const DEFAULT_BASE_URL = 'http://127.0.0.1:11434'
const DEFAULT_CONTEXT_WINDOW = 32768
const DEFAULT_MAX_TOKENS = 8192
const TAG_CACHE_MS = 5_000
const SHOW_CACHE_MS = 60_000
const REFRESH_INTERVAL_MS = 30_000
const REQUEST_TIMEOUT_MS = 3_000

/** App-attribution header; mirrors the shape of the harness `attributionHeaders`. */
const USER_AGENT = (() => {
  const suffix = process.env.DSH_USER_AGENT_SUFFIX
  const base = 'deepseek-harness (+https://github.com/deepseek-ai/deepseek-harness)'
  return typeof suffix === 'string' && /^[!#$%&'*+.^_`|~0-9A-Za-z-]+(?:\/[!#$%&'*+.^_`|~0-9A-Za-z-]+)?$/.test(suffix)
    ? `${base} ${suffix}`
    : base
})()

export const name = 'ollama'
export const inject = ['llm']

/**
 * Mount the provider and keep the advertised catalog fresh.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {unknown} rawConfig - the `ollama` row configuration.
 */
export function apply(ctx, rawConfig) {
  const config = resolveConfig(rawConfig)
  const adapter = createAdapter(ctx, config)
  ctx.llm.registerAdapter([PROVIDER], adapter)

  // Ollama gains models through `ollama pull`, outside DSH. Poll the local
  // server and tell resident model pickers when the installed set changed.
  if (typeof ctx.interval === 'function' && typeof ctx.emit === 'function') {
    ctx.effect(() => {
      let lastKey = ''
      let busy = false
      const check = async () => {
        if (busy) return
        busy = true
        try {
          const models = await adapter.listModels(PROVIDER)
          const key = models.map(model => model.id).join('\u0000')
          if (lastKey !== '' && key !== lastKey) ctx.emit('llm/models-updated', PROVIDER)
          lastKey = key
        } catch {
          // An unreachable server is expected while Ollama is starting.
        } finally {
          busy = false
        }
      }
      void check()
      return ctx.interval(() => { void check() }, REFRESH_INTERVAL_MS)
    })
  }
}

/**
 * Normalize the row configuration. Unknown or malformed fields fall back to
 * defaults so a typo cannot prevent the plugin from mounting.
 * @param {unknown} raw - raw row config.
 */
function resolveConfig(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  return {
    baseURL: normalizeBaseURL(input.baseURL),
    models: normalizeModels(input.models),
    defaultContextWindow: positiveInt(input.defaultContextWindow, DEFAULT_CONTEXT_WINDOW),
    maxContextWindow: positiveInt(input.maxContextWindow, DEFAULT_CONTEXT_WINDOW),
    defaultMaxTokens: positiveInt(input.defaultMaxTokens, DEFAULT_MAX_TOKENS),
    keepAlive: typeof input.keepAlive === 'string' && input.keepAlive.trim() !== '' ? input.keepAlive.trim() : '5m',
    think: typeof input.think === 'boolean' ? input.think : undefined,
  }
}

/** @param {unknown} value */
function normalizeBaseURL(value) {
  if (typeof value !== 'string' || value.trim() === '') return DEFAULT_BASE_URL
  let url = value.trim().replace(/\/+$/, '')
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `http://${url}`
  return url
}

/** @param {unknown} value */
function positiveInt(value, fallback) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fallback
}

/** @param {unknown} value */
function normalizeModels(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  /** @type {Array<Record<string, unknown>>} */
  const models = []
  for (const item of value) {
    if (item === null || typeof item !== 'object') continue
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    const input = Array.isArray(item.input)
      ? item.input.filter(modality => modality === 'text' || modality === 'image')
      : []
    models.push({
      id,
      ...(typeof item.name === 'string' && item.name.trim() !== '' ? { name: item.name.trim() } : {}),
      ...(typeof item.description === 'string' && item.description.trim() !== '' ? { description: item.description.trim() } : {}),
      ...(typeof item.contextWindow === 'number' && Number.isSafeInteger(item.contextWindow) && item.contextWindow > 0
        ? { contextWindow: item.contextWindow }
        : {}),
      ...(typeof item.maxTokens === 'number' && Number.isSafeInteger(item.maxTokens) && item.maxTokens > 0
        ? { maxTokens: item.maxTokens }
        : {}),
      ...(input.length > 0 ? { input: [...new Set(input)] } : {}),
      ...(Array.isArray(item.reasoningEfforts) ? { reasoningEfforts: item.reasoningEfforts } : {}),
      ...(typeof item.defaultEffort === 'string' && item.defaultEffort !== '' ? { defaultEffort: item.defaultEffort } : {}),
    })
  }
  return models
}

/** Failure with a provider-neutral code, turned into a terminal finish chunk. */
class OllamaError extends Error {
  constructor(message, code, status) {
    super(message)
    this.name = 'OllamaError'
    this.code = code
    if (status !== undefined) this.status = status
  }
}

/**
 * Build the adapter object registered on `ctx.llm`.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {ReturnType<typeof resolveConfig>} config - resolved row config.
 */
function createAdapter(ctx, config) {
  /** @type {{at: number, models: Array<Record<string, unknown>>}} */
  let tagCache = { at: 0, models: [] }
  /** @type {Map<string, {at: number, value: {capabilities: string[], contextLength?: number} | null}>} */
  const showCache = new Map()

  const attachments = () => {
    try {
      return ctx.get('attachments')
    } catch {
      return undefined
    }
  }

  /**
   * POST/GET an Ollama endpoint. A zero timeout leaves long streams unbounded.
   * @param {string} url - absolute endpoint.
   * @param {RequestInit} init - fetch options.
   * @param {number} timeoutMs - per-operation bound; 0 when streaming.
   * @param {AbortSignal | undefined} signal - caller cancellation.
   */
  const request = async (url, init, timeoutMs, signal) => {
    const controller = new AbortController()
    let timer
    const onAbort = () => controller.abort(signal?.reason)
    if (signal !== undefined) {
      if (signal.aborted) controller.abort(signal.reason)
      else signal.addEventListener('abort', onAbort, { once: true })
    }
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        const timeout = new Error(`Ollama request timed out after ${timeoutMs} ms`)
        timeout.name = 'TimeoutError'
        controller.abort(timeout)
      }, timeoutMs)
    }
    try {
      return await fetch(url, { ...init, signal: controller.signal })
    } finally {
      if (timer !== undefined) clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }

  /** Installed models from `/api/tags`, cached briefly. */
  const installedModels = async () => {
    const now = Date.now()
    if (now - tagCache.at < TAG_CACHE_MS) return tagCache.models
    try {
      const response = await request(`${config.baseURL}/api/tags`, {
        method: 'GET',
        headers: { accept: 'application/json', 'user-agent': USER_AGENT },
      }, REQUEST_TIMEOUT_MS)
      if (!response.ok) throw await httpFailure(response)
      const body = await response.json()
      const list = Array.isArray(body?.models) ? body.models : []
      const models = list.flatMap((entry) => {
        const id = typeof entry?.name === 'string' && entry.name !== '' ? entry.name : ''
        if (id === '') return []
        const capabilities = Array.isArray(entry.capabilities)
          ? entry.capabilities.filter(capability => typeof capability === 'string')
          : []
        const vision = capabilities.includes('vision')
        return [{
          provider: PROVIDER,
          id,
          name: id,
          inputModalities: vision ? ['text', 'image'] : ['text'],
        }]
      })
      tagCache = { at: now, models }
      return models
    } catch {
      tagCache = { at: now, models: [] }
      return []
    }
  }

  /** Metadata from `/api/show`, cached; failures are cached as absent. */
  const showModel = async (model) => {
    const now = Date.now()
    const cached = showCache.get(model)
    if (cached !== undefined && now - cached.at < SHOW_CACHE_MS) {
      if (cached.value === null) throw new OllamaError(`Ollama cannot describe model "${model}"`, 'UNKNOWN_MODEL')
      return cached.value
    }
    try {
      const response = await request(`${config.baseURL}/api/show`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': USER_AGENT },
        body: JSON.stringify({ model }),
      }, REQUEST_TIMEOUT_MS * 2)
      if (!response.ok) throw await httpFailure(response)
      const body = await response.json()
      const capabilities = Array.isArray(body?.capabilities)
        ? body.capabilities.filter(capability => typeof capability === 'string')
        : []
      let contextLength
      const info = body?.model_info
      if (info !== null && typeof info === 'object') {
        for (const [key, value] of Object.entries(info)) {
          if (key.endsWith('.context_length') && typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
            contextLength = Math.max(contextLength ?? 0, value)
          }
        }
      }
      const value = { capabilities, ...contextLength === undefined ? {} : { contextLength } }
      showCache.set(model, { at: now, value })
      return value
    } catch (error) {
      showCache.set(model, { at: now, value: null })
      throw error
    }
  }

  /** Normalize a custom reasoning-effort declaration. */
  const reasoningOf = (entry) => {
    if (entry?.reasoningEfforts === undefined) return undefined
    const efforts = []
    const seen = new Set()
    for (const item of entry.reasoningEfforts) {
      const id = typeof item === 'string' ? item : item?.id
      const label = typeof item === 'string' ? item : item?.name ?? item?.id
      if (typeof id !== 'string' || id === '' || seen.has(id)) continue
      seen.add(id)
      efforts.push({ id, name: typeof label === 'string' && label !== '' ? label : id })
    }
    if (efforts.length === 0) return undefined
    const defaultEffort = typeof entry.defaultEffort === 'string' && seen.has(entry.defaultEffort)
      ? entry.defaultEffort
      : undefined
    return { efforts, ...defaultEffort === undefined ? {} : { defaultEffort } }
  }

  return {
    providerInfo(provider) {
      return { id: provider, name: DISPLAY_NAME }
    },

    providerRetryPolicy() {
      return undefined
    },

    imageRequestPricing() {
      return undefined
    },

    imageRequestTarget(provider, model, image) {
      return { width: image.width, height: image.height, maxBytes: image.bytes }
    },

    async listModels(provider) {
      const merged = new Map()
      for (const model of await installedModels()) merged.set(model.id, model)
      for (const entry of config.models) {
        const installed = merged.get(entry.id)
        const description = entry.description ?? installed?.description
        merged.set(entry.id, {
          provider,
          id: entry.id,
          name: entry.name ?? installed?.name ?? entry.id,
          ...description === undefined ? {} : { description },
          inputModalities: entry.input ?? installed?.inputModalities ?? ['text'],
        })
      }
      return [...merged.values()]
    },

    async resolveModel(provider, model, signal) {
      const entry = config.models.find(candidate => candidate.id === model)
      let shown
      if (signal?.aborted !== true) {
        try {
          shown = await showModel(model)
        } catch {
          // An uninstalled or unreachable model still resolves with config defaults;
          // the request itself reports the provider failure.
        }
      }
      const contextCap = entry?.contextWindow
        ?? Math.min(shown?.contextLength ?? config.defaultContextWindow, config.maxContextWindow)
      const contextWindow = Math.max(1, contextCap)
      const defaultMaxTokens = Math.max(1, Math.min(entry?.maxTokens ?? config.defaultMaxTokens, contextWindow))
      const inputModalities = entry?.input
        ?? (shown?.capabilities.includes('vision') === true ? ['text', 'image'] : ['text'])
      const reasoning = reasoningOf(entry)
      return {
        provider,
        id: model,
        name: entry?.name ?? model,
        ...entry?.description === undefined ? {} : { description: entry.description },
        context: { contextWindow },
        defaultMaxTokens,
        inputModalities: [...inputModalities],
        ...reasoning === undefined ? {} : { reasoning },
      }
    },

    async prepareCall(provider, model, signal) {
      const info = await this.resolveModel(provider, model, signal)
      return {
        model: info,
        stream: (options) => this.stream(options),
      }
    },

    async *stream(options) {
      /** @type {null | {type: string, index: number, text: string, id?: string, name?: string, args?: string}} */
      let open = null
      let index = 0

      const beforeBlock = () => {
        if (open === null) return undefined
        const block = open.type === 'tool-call'
          ? { type: 'tool-call', id: open.id, name: open.name, arguments: open.args }
          : { type: open.type, text: open.text }
        const chunk = { type: 'block-end', index: open.index, block }
        open = null
        return chunk
      }

      try {
        if (options.signal?.aborted) {
          yield abortedFinish()
          return
        }
        const info = await this.resolveModel(PROVIDER, options.model, options.signal)
        const contextWindow = info.context?.contextWindow ?? config.defaultContextWindow
        const wire = await buildMessages(options, options.signal)
        const body = {
          model: options.model,
          messages: wire,
          stream: true,
          keep_alive: config.keepAlive,
          options: {
            num_ctx: contextWindow,
            ...typeof options.temperature === 'number' ? { temperature: options.temperature } : {},
            ...typeof options.maxTokens === 'number' ? { num_predict: options.maxTokens } : {},
            ...Array.isArray(options.stop) && options.stop.length > 0 ? { stop: options.stop } : {},
          },
          ...buildTools(options.tools),
          ...thinkField(config.think, options.reasoningEffort),
        }
        const response = await request(`${config.baseURL}/api/chat`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/x-ndjson',
            'user-agent': USER_AGENT,
          },
          body: JSON.stringify(body),
        }, 0, options.signal)
        if (!response.ok) {
          yield finishOf('error', await httpFailure(response))
          return
        }
        if (response.body === null) {
          yield finishOf('error', new OllamaError('Ollama returned an empty response body', 'STREAM_CLOSED'))
          return
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let toolCalls = 0
        let sawContent = false
        let usage
        let finishReason = 'stop'
        let done = false

        read: while (true) {
          const { value, done: ended } = await reader.read()
          if (ended) break
          buffer += decoder.decode(value, { stream: true })
          let newline
          while ((newline = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, newline).replace(/\r$/, '').trim()
            buffer = buffer.slice(newline + 1)
            if (line === '') continue
            let event
            try {
              event = JSON.parse(line)
            } catch {
              if (open !== null) yield beforeBlock()
              yield finishOf('error', new OllamaError('Ollama streamed a malformed NDJSON line', 'INVALID_RESPONSE'))
              return
            }
            if (typeof event?.error === 'string' && event.error !== '') {
              if (open !== null) yield beforeBlock()
              yield finishOf('error', new OllamaError(`Ollama error: ${event.error}`, codeForMessage(event.error)))
              return
            }
            const message = event?.message
            if (message !== null && typeof message === 'object') {
              if (typeof message.thinking === 'string' && message.thinking !== '') {
                sawContent = true
                if (open?.type !== 'reasoning') {
                  const closed = beforeBlock()
                  if (closed !== undefined) yield closed
                  open = { type: 'reasoning', index, text: '' }
                  yield { type: 'block-start', index, blockType: 'reasoning' }
                  index += 1
                }
                open.text += message.thinking
                yield { type: 'reasoning-delta', index: open.index, text: message.thinking }
              }
              if (typeof message.content === 'string' && message.content !== '') {
                sawContent = true
                if (open?.type !== 'text') {
                  const closed = beforeBlock()
                  if (closed !== undefined) yield closed
                  open = { type: 'text', index, text: '' }
                  yield { type: 'block-start', index, blockType: 'text' }
                  index += 1
                }
                open.text += message.content
                yield { type: 'text-delta', index: open.index, text: message.content }
              }
              if (Array.isArray(message.tool_calls)) {
                for (const call of message.tool_calls) {
                  const functionCall = call?.function
                  const callName = typeof functionCall?.name === 'string' ? functionCall.name : ''
                  if (callName === '') continue
                  const callId = typeof call.id === 'string' && call.id !== '' ? call.id : randomUUID()
                  const rawArguments = typeof functionCall.arguments === 'string'
                    ? functionCall.arguments
                    : JSON.stringify(functionCall.arguments ?? {})
                  sawContent = true
                  toolCalls += 1
                  const closed = beforeBlock()
                  if (closed !== undefined) yield closed
                  open = { type: 'tool-call', index, text: '', id: callId, name: callName, args: rawArguments }
                  yield { type: 'block-start', index, blockType: 'tool-call' }
                  index += 1
                  yield { type: 'tool-call-delta', index: open.index, id: callId, name: callName, argumentsDelta: rawArguments }
                  yield beforeBlock()
                }
              }
            }
            if (event?.done === true) {
              done = true
              finishReason = typeof event.done_reason === 'string' ? event.done_reason : 'stop'
              const input = typeof event.prompt_eval_count === 'number' && Number.isSafeInteger(event.prompt_eval_count)
                ? event.prompt_eval_count
                : undefined
              const output = typeof event.eval_count === 'number' && Number.isSafeInteger(event.eval_count)
                ? event.eval_count
                : undefined
              if (input !== undefined || output !== undefined) {
                usage = {
                  inputTokens: input ?? 0,
                  outputTokens: output ?? 0,
                  totalTokens: (input ?? 0) + (output ?? 0),
                }
              }
              break read
            }
          }
        }

        if (open !== null) yield beforeBlock()
        if (!done) {
          yield finishOf('error', options.signal?.aborted === true
            ? abortedFailure()
            : new OllamaError('Ollama closed the stream before it finished', 'STREAM_CLOSED'))
          return
        }
        if (usage !== undefined) yield { type: 'usage', usage }
        if (!sawContent) {
          yield finishOf('error', new OllamaError('Ollama completed with no content', 'EMPTY_RESPONSE'))
          return
        }
        yield {
          type: 'finish',
          reason: {
            kind: toolCalls > 0 ? 'tool-calls' : finishReason === 'length' ? 'max-tokens' : 'stop',
          },
        }
      } catch (error) {
        if (open !== null) yield beforeBlock()
        if (options.signal?.aborted === true) {
          yield finishOf('aborted', abortedFailure())
          return
        }
        yield finishOf('error', toFailure(error))
      }
    },
  }

  /** Convert durable history into Ollama wire messages. */
  async function buildMessages(options, signal) {
    const wire = []
    const systemTexts = []
    if (typeof options.system === 'string' && options.system.trim() !== '') systemTexts.push(options.system)
    /** @type {Map<string, string>} */
    const callNames = new Map()
    for (const message of options.messages) {
      if (message.role === 'system') {
        const text = textOf(message.content)
        if (text !== '') systemTexts.push(text)
        continue
      }
      if (message.role === 'developer') {
        const text = textOf(message.content)
        if (text !== '') wire.push({ role: 'system', content: text })
        continue
      }
      if (message.role === 'user') {
        const content = []
        const images = []
        for (const block of message.content) {
          if (block.type === 'text') content.push(block.text)
          else if (block.type === 'image' && block.offloaded !== true) {
            images.push(await imageBase64(block.attachment, signal))
          }
        }
        const text = content.join('\n')
        if (text === '' && images.length === 0) continue
        wire.push({ role: 'user', content: text, ...images.length > 0 ? { images } : {} })
        continue
      }
      if (message.role === 'assistant') {
        const text = textOf(message.content)
        const toolCalls = []
        for (const block of message.content) {
          if (block.type !== 'tool-call') continue
          callNames.set(block.id, block.name)
          toolCalls.push({
            id: block.id,
            function: { name: block.name, arguments: parseArguments(block.arguments) },
          })
        }
        if (text === '' && toolCalls.length === 0) continue
        wire.push({ role: 'assistant', content: text, ...toolCalls.length > 0 ? { tool_calls: toolCalls } : {} })
        continue
      }
      if (message.role === 'tool') {
        const toolName = callNames.get(message.toolCallId)
        wire.push({
          role: 'tool',
          content: textOf(message.content),
          ...toolName === undefined ? {} : { tool_name: toolName },
        })
      }
    }
    const system = systemTexts.filter(text => text !== '').join('\n\n')
    if (system !== '') wire.unshift({ role: 'system', content: system })
    return wire
  }

  /** Read one durable image through the attachment service as base64. */
  async function imageBase64(reference, signal) {
    const store = attachments()
    if (store === undefined || typeof store.readImage !== 'function') {
      throw new OllamaError('Ollama image input requires the attachment service', 'UNSUPPORTED_CONTENT')
    }
    const stored = await store.readImage(reference, signal)
    if (stored === undefined || !(stored.data instanceof Uint8Array)) {
      throw new OllamaError('Ollama image input could not be read', 'INVALID_REQUEST')
    }
    return Buffer.from(stored.data).toString('base64')
  }
}

/** Join the text blocks of one message. */
function textOf(content) {
  return content
    .filter(block => block.type === 'text')
    .map(block => block.text)
    .join('\n')
}

/** Parse durable raw-JSON tool arguments into an object Ollama accepts. */
function parseArguments(raw) {
  try {
    const value = JSON.parse(raw)
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch {
    return {}
  }
}

/** Map the active tool schemas to Ollama's function-calling shape. */
function buildTools(tools) {
  if (!Array.isArray(tools) || tools.length === 0) return {}
  const wire = tools
    .filter(tool => typeof tool?.name === 'string' && tool.name !== '')
    .map(tool => ({
      type: 'function',
      function: {
        name: tool.name,
        description: typeof tool.description === 'string' ? tool.description : '',
        parameters: tool.parameters !== null && typeof tool.parameters === 'object'
          ? tool.parameters
          : { type: 'object', properties: {} },
      },
    }))
  return wire.length === 0 ? {} : { tools: wire }
}

/** The optional Ollama `think` field. */
function thinkField(configured, effort) {
  if (configured !== undefined) return { think: configured }
  if (effort === undefined) return {}
  return { think: effort !== 'off' }
}

/** One terminal finish chunk. */
function finishOf(kind, failure) {
  return { type: 'finish', reason: { kind, failure } }
}

function abortedFailure() {
  return { message: 'Ollama request aborted', code: 'ABORTED' }
}

function abortedFinish() {
  return finishOf('aborted', abortedFailure())
}

/** Normalize a thrown value into the finish-chunk failure facts. */
function toFailure(error) {
  if (error instanceof OllamaError) {
    return {
      message: error.message,
      code: error.code,
      ...error.status === undefined ? {} : { status: error.status },
    }
  }
  const message = error instanceof Error && error.message !== '' ? error.message : 'Ollama request failed'
  const code = error?.name === 'TimeoutError'
    ? 'TIMEOUT'
    : error instanceof TypeError
      ? 'TRANSPORT'
      : 'UNKNOWN'
  return { message, code }
}

/** Read the provider error body once and classify it. */
async function httpFailure(response) {
  let detail = ''
  try {
    detail = (await response.text()).replace(/\s+/g, ' ').trim().slice(0, 500)
  } catch {
    // The status alone still identifies the failure.
  }
  const message = `Ollama returned HTTP ${response.status}${detail === '' ? '' : `: ${detail}`}`
  return new OllamaError(message, codeForStatus(response.status, detail), response.status)
}

function codeForStatus(status, detail) {
  const text = detail.toLowerCase()
  if (status === 404 && /model|not found|pull/i.test(text)) return 'UNKNOWN_MODEL'
  if (status === 400 && /context|too large|too long|exceed/i.test(text)) return 'CONTEXT_WINDOW_EXCEEDED'
  if (status === 401 || status === 403) return 'AUTH'
  if (status === 429) return 'RATE_LIMIT'
  if (status >= 500) return 'SERVER'
  return 'INVALID_REQUEST'
}

function codeForMessage(message) {
  const text = message.toLowerCase()
  if (/not found|no such model|pull/.test(text)) return 'UNKNOWN_MODEL'
  if (/context|too large|too long|exceed/.test(text)) return 'CONTEXT_WINDOW_EXCEEDED'
  return 'INVALID_REQUEST'
}
