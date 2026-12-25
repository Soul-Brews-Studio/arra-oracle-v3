# Embedder as a plugin (analysis, 2026-12-08)

Status: built (#3123 to #3125); the analysis below is kept as written. Step 4 of the order is done: `openai`, `gemini` and `cloudflare-ai` left core on 2026-12-21, one row each in docs/RETIRED.md. Only `arra-embed-ollama` and `arra-embed-openai` exist as plugins; there is no `embed-gemini` or Cloudflare plugin.

When it was written: analysis only, nothing built. Measured on `delta` at f17c24ea and on one machine (4 collections, all on
the `ollama` backend, two endpoints).

Verdict: yes. Core already talks to its embedders over HTTP in practice, and three of the four pieces the move
needs exist. What is missing is a registry for embedders and two read endpoints on the contract.

```
╔══════════════════════════════════════════════════════════════════════════╗
║  EMBEDDER OUT OF CORE — analysis                arra-oracle delta 09:13  ║
║  6 backends in core · 1,127 lines · 1 already speaks plain HTTP: remote  ║
╚══════════════════════════════════════════════════════════════════════════╝

 1 ─ TODAY                                      src/vector  41 files, 4,462 lines
   ┌───────────────────────── arra core ──────────────────────────┐
   │ search ─┐                                                    │
   │ indexer ┼─► store adapter ─► EmbeddingProvider.embed(texts)  │
   │ worker ─┘   (lancedb ...)         │                          │
   │              ┌────────┬───────┬───┴────┬────────────┬────┐   │
   │              ▼        ▼       ▼        ▼            ▼    ▼   │
   │           ollama   openai  gemini  cloudflare  chroma- remote│
   │           + local  API key API key API key     internal  │   │
   └──────────────│───────────────────────────────────────────│───┘
                  ▼                                           ▼
        Ollama :11434  bge-m3           any URL: POST {texts, input,
        ANE pool :11445 gemma  (down)            type, model} -> vectors
   this machine: 4 collections, 4 of 4 use backend "ollama" = HTTP already

 2 ─ PROPOSED
   ┌──────────────────────── arra core ───────────────────────────┐
   │ search / indexer / worker                                    │
   │        │                                                     │
   │        ▼                                                     │
   │  embedder registry ── choose: per collection, + one primary  │
   │        │              guard: model + dimension per collection│
   │        ▼              probe: GET /health   fallback chain    │
   │  ONE client: the remote contract                             │
   └────────│─────────────────────────────────────────────────────┘
            │ HTTP   POST /embed   GET /health   GET /info
     ┌──────┴───────┬───────────────┬───────────────┬─────────────┐
     ▼              ▼               ▼               ▼             ▼
  embed-ollama   embed-ane      embed-openai   embed-gemini   yours
  plugin         plugin         plugin         plugin         plugin
  server:{command, healthPath, autostart}  <- plugin.json has this today
  install:  maw plugin install <owner>/arra-embed-<name>
  each keeps its own API key, model list and task prefixes

 3 ─ WHAT EXISTS / WHAT IS MISSING
   OK   remote backend            embedding-backends.ts:34   123 lines
   OK   plugin "server" surface   unified-manifest.ts:34, loader mounts it
   OK   per-collection embedder   vector-server.json  embedder:{backend,url}
   OK   identity guard            embedder-identity.ts (model + dimension)
   OK   service registry          vector STORES only (builtin | proxy)
   - -  embedder registry         register / test / list / choose   MISSING
   - -  GET /info on the contract dimensions, max batch, models     MISSING
   - -  plugin.json "embedder"    auto-register when a plugin loads MISSING

 4 ─ ORDER                                        each step ships alone
   1  write the contract down; add /health + /info to the remote client
   2  embedder registry (reuse the service registry, capability "embed")
      + collection.embedder.service = "<name>"  + Studio: Vector > Embedders
   3  first plugins: embed-ane (it is external already), embed-ollama
   4  move openai, gemini, cloudflare-ai out; RETIRED.md row for each
   keep in core forever:  the client, the registry, the guard, the fallback

 (!) a provider is built in 3 places (factory, the health probe,
     index-model.ts): they must share one resolver, or two paths live on.

```

## The contract (from `RemoteHttpEmbeddings`, src/vector/embedding-backends.ts)

- `POST <url>` with `{ texts, input, type, model }`; `type` is `query` or `passage`. Answer: one vector per text.
- To add: `GET /health`, and `GET /info` answering model names, dimensions and the largest batch.
- The service owns its task prefixes (EmbeddingGemma) and its API key. Core never sees a key.

## Risks

- A query needs its embedder up. True today for Ollama; the registry must keep the fallback chain and the FTS fallback.
- Start order: a plugin server with `autostart` must be healthy before the first probe, or health reads degraded.
- Vectors from two models must never share a collection: the identity guard stays in core and reads `/info`.
- A provider is built in three places (factory, health probe, index-model.ts); they have to share one resolver.
  (Corrected 2026-12-08: an earlier line here said seven store adapters build their own. They are handed theirs.)

## Decisions (#3121 open questions)

Settled on 2026-12-21. The reasoning and the numbers are in
[the benchmark note](../benchmarks/embed-http-vs-inprocess.md#decisions-3121-open-questions); in short:

1. **`embed-ollama` is a real proxy that serves the contract.** `arra-embed-ollama` already does, and the hop costs
   about 2% at p95. Core keeps its own `ollama` backend for collections that do not name a service.
2. **The registry lives in `vector-server.json`**, which is what `src/vector/embedder-registry.ts` already does.
3. **A collection uses one service.** `fallbackChain` stays for backend types only. A service fallback can come later,
   behind the identity guard, if someone needs it.
4. **`OLLAMA_BASE_URL` and `ORACLE_EMBEDDER_URL` stay unmapped** (the Phase 4 leftover from #3125). They configure
   `ollama` and `remote`, which core still builds; mapping them to a service would change a live provider. The same
   note sits in `src/vector/embedder-moved-service.ts`.
