# Local Ollama

Adds an **Ollama** provider to DeepSeek Harness so you can run models that the
DeepSeek routes do not offer. The plugin talks to Ollama's native `/api/chat`
endpoint, streams thinking and answer tokens, forwards tool calls, and lists
every model installed on the local server.

The provider appears under **Ollama** in the composer model picker and in the
`/model` popup. There is no API key: a local Ollama server needs none.

## Use

1. Start Ollama (`ollama serve`, or open the Ollama app) on the same machine.
2. Open the model picker in the composer and choose **Ollama → a model**.
3. To add a model, run `ollama pull <model>` and either wait up to 30 seconds
   or reopen the picker. Installed models are discovered automatically.
4. Pick the model and send a message as usual.

The plugin polls `/api/tags` and publishes `llm/models-updated` when the
installed set changes, so open pickers refresh without a restart.

## Configuration

The row is inserted by this bundle's `cordis.patch.yml`. Override any field in
the profile's `cordis.patch.yml` to change it:

```yaml
- id: ollama
  name: '@local/dsh-ollama'
  config:
    baseURL: http://127.0.0.1:11434
    maxContextWindow: 32768
    defaultMaxTokens: 8192
    keepAlive: 5m
    think: false
    models:
      - id: qwen3-vl:4b
        name: Qwen3 VL 4B
        contextWindow: 32768
        maxTokens: 8192
        input: [text, image]
      - id: llama3.2:3b
        name: Llama 3.2 3B
```

| Field | Default | Meaning |
|---|---|---|
| `baseURL` | `http://127.0.0.1:11434` | Ollama server address. A value without a scheme gets `http://`. |
| `maxContextWindow` | `32768` | Upper bound for a model's effective context window. The harness compacts before this fills. Lower it on memory-constrained machines; raise it for long-context models. |
| `defaultContextWindow` | `32768` | Context used when Ollama cannot report one. |
| `defaultMaxTokens` | `8192` | Default output cap (`num_predict`), including thinking tokens. |
| `keepAlive` | `5m` | Ollama's model keep-alive duration. |
| `think` | unset | Force Ollama's `think` flag. Unset keeps the model's default. A reasoning effort of `off` sends `think: false`. |
| `models` | `[]` | Extra or overriding model entries. They are merged with the models discovered from Ollama. |

Each `models` entry accepts `id`, `name`, `description`, `contextWindow`,
`maxTokens`, `input` (`text` and/or `image`), `reasoningEfforts`, and
`defaultEffort`. Entries for models that are not installed still appear in the
picker; requests for them fail with `UNKNOWN_MODEL` until the model is pulled.

## Behavior and limitations

- **Native Ollama API.** Requests go to `POST /api/chat` with NDJSON streaming.
  Thinking tokens become reasoning blocks, text becomes text blocks, and tool
  calls become durable tool-call blocks.
- **Tools.** The active tool schemas are sent on every request. Dynamic tool
  additions and removals recorded as developer messages are not replayed
  individually, because Ollama does not support tool-definition updates inside
  a conversation; the current tool list is always in effect.
- **Images.** Vision-capable models accept pasted images. Image blocks are read
  through the harness attachment service and sent as base64. This requires that
  service to be mounted in the profile.
- **Context.** The plugin advertises the effective context window and passes it
  as `num_ctx`. The default cap of 32768 keeps memory bounded; a 4-billion
  parameter model with a 262k KV cache can otherwise exhaust unified memory.
  The harness system prompt is roughly 15k tokens, so going much below 32k
  leaves little room for conversation.
- **Reasoning levels.** The picker shows effort levels only when a `models`
  entry declares `reasoningEfforts`; otherwise the model's own thinking default
  applies. Effort `off` sends `think: false`, any other effort sends
  `think: true`.
- **No credential storage.** Nothing is written to the credential store, and no
  secret is read. The server address is the only network destination.
- **One process.** Requests run in the DSH process; the model itself runs
  inside Ollama.

This provider is independent of the `llm-pi-ai` OpenAI-compatible route. If an
older hand-written route pointed at `http://localhost:11434/`, remove that
route; the root path is not an OpenAI-compatible endpoint.

## Troubleshooting

- **No Ollama group in the picker:** check `curl http://127.0.0.1:11434/api/tags`
  and that `baseURL` matches the server.
- **A pulled model is missing:** the tag cache is 5 seconds and the poll runs
  every 30; reopen the picker.
- **First response is slow:** Ollama loads the model on the first request. The
  effective `num_ctx` triggers a reload when it differs from the loaded one.
- **`HTTP 404: model ... not found`:** run `ollama pull <id>`; the id must match
  `ollama list` exactly.
