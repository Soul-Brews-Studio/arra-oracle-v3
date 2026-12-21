# Embedder HTTP contract (version 1)

Part of the embedders-as-plugins proposal (#3121, phase 1 = #3122). One small HTTP API that every embedding
service speaks, and the one client in core that calls it (`RemoteHttpEmbeddings`,
`src/vector/embedding-backends.ts`). Tested by `tests/unit/vector/embedder-contract.test.ts`.

## The contract

```
POST <endpoint>/embed
  { "texts": ["…"], "type": "query" | "passage", "model": "<optional>" }
  -> 200 { "embeddings": [[…], …], "model": "<name>", "dimensions": 1024 }

GET <endpoint>/health   -> 200 { "status": "ok" }
GET <endpoint>/info     -> 200 { "contract": 1, "models": [{ "name", "dimensions", "maxBatch", "maxInputChars" }] }
```

- `texts` in, one vector per text out, same order. The client keeps sending `input` beside `texts` and keeps
  accepting the three response shapes below, so an OpenAI-compatible or Ollama-compatible server works unchanged.
- `type` is a hint. The **service** applies task prefixes (EmbeddingGemma's `task: search result | query:`), not core.
- Errors: non-2xx with `{ "error": "…" }`. `429` and `503` are retryable; anything else is not.
- The service owns its API key. Core never reads a provider key.

## What the client does

**Request.** `POST` with `content-type: application/json` and the body
`{ "texts": [...], "input": [...], "type": "query" | "passage" | undefined, "model": "<name>" | undefined }`.
`input` carries the same array as `texts` so a server that reads the OpenAI field name works without a change.
Undefined fields are left out of the JSON.

**Response shapes accepted** (`parseRemoteEmbeddingResponse`). Any of the three; the first that matches wins:

| Shape | Example | Order |
|---|---|---|
| native | `{ "embeddings": [[…], […]] }` | array order |
| OpenAI | `{ "data": [{ "embedding": […], "index": 1 }, { "embedding": […], "index": 0 }] }` | sorted by `index` (missing index counts as 0) |
| single | `{ "embedding": […] }` | one vector, for a one-text request |

Every vector must be a non-empty array of finite numbers, and there must be exactly one per input text. Anything
else (a missing array, an empty vector, a wrong count) is an error, not a silent truncation. The error reaches the
caller as `EmbeddingUnavailableError`, which search treats as "fall back to FTS5". The dimension is learned from
the first vector returned.

**Base URL rule** (`embedderBaseUrl`). `/health` and `/info` hang off the service root, derived from the embed URL:
a trailing `/` is dropped; if the URL then ends in `/embed`, that suffix is removed
(`http://host/x/embed` -> `http://host/x`); any other URL (an OpenAI-style path such as
`http://host:11434/v1/embeddings`) gives its origin (`http://host:11434`).

**Retry.** A `429` or `503` answer to `/embed` is retried once, after `retryDelayMs` (default 250 ms; `0` in
tests). Any other non-2xx status, a network error and a timeout are not retried. The second answer is final.
The fallback chain and the FTS5 fallback stay the only other recovery.

**`health()`.** `GET <base>/health`; `true` on any 2xx, `false` on anything else including a network error.
It never throws.

**`info()`.** `GET <base>/info`; the parsed `{ contract, models }`, or `null` when the route is missing (404 or any
non-2xx), the connection fails, or the body lists no valid model. Entries without a name or a positive integer
`dimensions` are dropped; `maxBatch` and `maxInputChars` are kept only when positive integers; `contract`
defaults to `1`. A server with no `/info` (plain Ollama, an OpenAI-compatible server) still works: the client then
learns the dimension from the first vector, as before.

## Who owns what

| Concern | Owner |
|---|---|
| Task prefixes, model aliases, batching limits | the service |
| Provider API keys | the service (its own environment); core never reads one |
| One model and one dimension per collection (identity guard), fallback to FTS5 | core |

## Plugins that serve the contract (#3125)

A plugin announces itself with an `embedder` block in `plugin.json`, next to its `server` block:

```json
{
  "name": "arra-embed-ollama",
  "server": { "command": "bun", "args": ["serve.ts"], "healthPath": "/health", "autostart": true },
  "embedder": { "contract": 1, "models": [{ "name": "bge-m3", "dimensions": 1024 }] }
}
```

- `contract` must be `1`; `models` is a list (may be empty) of `{ name, dimensions }`. `provides` derives to include `embedder`.
- When the server loads a plugin with both blocks (boot, install, enable, reload), it registers the service `embed:<plugin>`
  with `plugin: <plugin>` and the endpoint `http://127.0.0.1:<port>/api/plugins/<plugin>/server`: the plugin server behind
  core's proxy, which starts it on first use. The registry's default `model` is the plugin's only model, when it lists one.
- When the plugin is no longer loaded (uninstalled, disabled, block removed) its service is unregistered at the next
  load. A collection that still chose it is `degraded` and names the service; search answers from full text.
- A service the user registered under the same name is never overwritten or removed: the plugin is skipped with a warning.
  A user's `enabled: false` on the plugin's own entry survives a re-sync.
- Nothing is written to `vector-server.json` unless an entry changes. Core never reads a provider key: the plugin owns it.

## Health and the Studio picker (#3123)

- `GET /api/vector/health` (and `/status`) carry `embedders: [{ name, plugin?, enabled, status: "up" | "down" | "unknown", checkedAt? }]`.
  The answer never waits on a service: it returns the last probe (`GET <service>/health`, 2 s timeout) and, once that is
  older than 30 s, starts one probe in the background for the next call. A service never probed, or disabled, reads
  `unknown`. `src/vector/embedder-health.ts`. Each collection row in `engines[]` names its service as `embedderService`.
- The Vector overview picks a collection's service with `PUT /api/vector/config/:collection { embedderService }`
  (`""` = built-in backend) and shows the server's refusal text as it is written.

## Names that left core (#3125)

Core builds `none`, `local`, `remote`, `ollama` and `chromadb-internal`. `openai`, `gemini` and `cloudflare-ai` are no longer built; the table of
what is left and who answers is `MOVED_EMBEDDERS` in `src/vector/embedder-moved.ts`, and each has its row in `docs/RETIRED.md`.

- A `vector-server.json` or environment (`ORACLE_EMBEDDER`, `ORACLE_EMBEDDER_BACKEND`, `ORACLE_EMBEDDING_PROVIDER`, `EMBEDDER_TYPE`)
  that still names one does not stop the server. The name is kept, the embedder is `degraded` with a reason that names the provider
  and the plugin to install (or says that no plugin provides it), vector search is off and full-text search answers. No other provider
  answers in its place; as a fallback behind a working provider it is left out of the chain with one warning.
- When the plugin that replaced it is installed (`openai` is `arra-embed-openai`, service `embed:arra-embed-openai`), the old name embeds
  through that service: `ORACLE_EMBEDDER=openai` and `ORACLE_EMBEDDING_MODEL` keep their meaning, and one `[Embedder]` line says so
  (`src/vector/embedder-moved-service.ts`). Nothing else in the environment is mapped: `OLLAMA_BASE_URL` and `ORACLE_EMBEDDER_URL`
  configure `ollama` and `remote`, which core still builds, and putting a service in their place would change a provider that is live.
- `GET /api/vector/embedders` lists what plugins registered; that, not an API key in the environment, is how a cloud provider appears.
