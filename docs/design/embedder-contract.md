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
