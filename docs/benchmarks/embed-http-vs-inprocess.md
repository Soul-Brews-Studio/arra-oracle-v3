# embed(): loopback HTTP hop vs in-process (#3121, done-when 4)

Done-when 4 of #3121 asks that an embedder served as a plugin, over loopback HTTP, keeps `embed()` p95 within 10% of
the in-process path. The tool for it existed (`benchmarks/embedder-compare.ts`) but no numbers did. That tool times
HTTP services only and samples the live memory database, so it cannot time an in-process call. This measurement uses
a new script, `benchmarks/embed-http-vs-inprocess.ts`, beside it.

## What is compared

The model does not run inside bun. On the test machine it runs in a separate embedding service on the Apple Neural
Engine, which speaks the Ollama API on loopback. "In-process" is therefore arra's own client code calling that service
directly, which is how a core backend works today. The plugin path puts one more process in between, as an embedder
plugin does.

| Pair | In-process path | HTTP path |
| --- | --- | --- |
| transport | a fake embedder (a hash, 768 numbers) called as a function | arra's `RemoteHttpEmbeddings` → a child process on 127.0.0.1 serving the embedder contract → the same fake embedder |
| model | arra's `OllamaEmbeddings` → the embedding service | `RemoteHttpEmbeddings` → loopback plugin server (child process) → `OllamaEmbeddings` → the same service |

- 200 distinct short texts (14 to 31 characters, Thai and English), one text per `embed()` call, `type: query`.
- 10 warm-up calls per path before timing; they are not counted.
- The two paths alternate which goes first on every text, so a busy moment falls on both.
- Percentiles are nearest-rank, over 200 calls per path.
- Nothing is written except the JSON report; the service only answers embed requests and was not restarted.

## Machine

An Apple silicon Mac (16 GB memory), bun 1.4.4, model `embeddinggemma` (int8 weights, 768 dimensions) on the Neural
Engine. The machine was not idle: load average 8 to 9 during the runs. Three runs, back to back, 2026-12-21.

## Results

Model pair (ms):

| Run | in-process p50 | in-process p95 | HTTP p50 | HTTP p95 | added p50 | added p95 | p95 within 10% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | 31.56 | 35.27 | 32.15 | 34.76 | +0.59 (1.9%) | −0.50 (−1.4%) | yes |
| 2 | 31.19 | 31.76 | 31.77 | 32.26 | +0.58 (1.9%) | +0.50 (1.6%) | yes |
| 3 | 31.41 | 32.24 | 32.03 | 32.85 | +0.62 (2.0%) | +0.61 (1.9%) | yes |

Transport pair (ms): in-process p50 0.003 / p95 0.007; HTTP p50 0.087 to 0.090 / p95 0.119 to 0.133. The bare
loopback hop costs about 0.09 ms at p50 and 0.13 ms at p95.

> The plugin hop adds about 0.6 ms to a 31 ms embed: 2% at p50, under 2% at p95. Done-when 4 holds on this machine.

Notes:

- The model pair adds more (0.6 ms) than the bare hop (0.09 ms). The extra is the second JSON round of a 768-number
  vector (the plugin parses Ollama's answer and writes it again) and one more fetch from the plugin to the service.
- Run 1 shows a negative p95 delta: at p95 the noise from the busy machine is as large as the hop.
- The transport percentages (thousands of percent) are of a near-zero base and say nothing about real embedders.
  For an embedder in the 1 ms range the hop would be roughly 10%; every model measured in arra so far is far slower.

## Reproduce

```bash
bun benchmarks/embed-http-vs-inprocess.ts                     # transport pair only, no service needed
bun benchmarks/embed-http-vs-inprocess.ts --upstream http://127.0.0.1:<port> --model <model> \
  [--texts 200] [--warmup 10] [--out benchmarks/out/embed-http-vs-inprocess.json]
```

`--upstream` is any Ollama-shaped service (`POST /api/embed`); the plugin server is `benchmarks/embed-hop-server.ts`.

## Decisions (#3121 open questions)

The three open questions of #3121, answered from what was built on `delta`. Decided on 2026-12-21; the design note
`docs/design/embedder-as-plugin.md` points here.

1. **`embed-ollama`: a real proxy, not only a registration.** *Decided.* `arra-embed-ollama` already serves the
   embedder contract (`POST /embed`, `GET /health`, `GET /info`) in front of Ollama and registers as
   `embed:arra-embed-ollama`. A proxy keeps one contract for every service (health, info, dimensions, the identity
   guard), and the numbers above show its cost is about 2% of an embed. Core's own `ollama` backend stays for
   collections that do not name a service.
2. **The registry lives in `vector-server.json`.** *Decided, and already what the code does.*
   `src/vector/embedder-registry.ts` keeps the `embedders` block in the same file as the vector stores, under
   `ORACLE_DATA_DIR`. Plugin state (`~/.arra/plugins`) says what is installed; the registry says what a collection may
   use, and a non-plugin service (any URL) has no plugin state to live in. A plugin's install adds its entry there.
3. **One service per collection; no per-collection service fallback yet.** *Decided.* A collection that names a
   service embeds through that service only (`src/vector/embedder-service-choice.ts`); when the service is down the
   collection degrades and search falls back to full-text (FTS5), which is tested. `fallbackChain` stays as it is,
   for collections that use a backend type. A second service as fallback would have to report the same model and
   dimension, or its vectors land in the wrong space; add it only when someone needs it, checked by the same identity
   guard.
