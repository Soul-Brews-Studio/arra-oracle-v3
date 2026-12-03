# Telemetry: where the time goes

arra can trace every request and every slow job with OpenTelemetry. It is off by default.

```bash
ORACLE_OTEL=1 bun run server          # exports to http://127.0.0.1:4318/v1/traces
```

Then look at the traces in any OTLP receiver:

- **Jaeger** (UI at http://127.0.0.1:16686): no Docker needed, the release binary runs as is.
  ```bash
  ./jaeger --set=extensions.jaeger_query.http.endpoint=127.0.0.1:16686 \
           --set=extensions.jaeger_query.grpc.endpoint=127.0.0.1:16685
  ```
  Without the two `--set` flags the UI listens on every interface.
- **No UI**: `bun scripts/otel-sink.ts` prints each span as it arrives and a slowest-first table on Ctrl-C.

| Variable | Default | Meaning |
|---|---|---|
| `ORACLE_OTEL` | off | `1` turns tracing on |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | `http://127.0.0.1:4318/v1/traces` | where spans go |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | | base URL; `/v1/traces` is added |
| `OTEL_SERVICE_NAME` | `arra-oracle` | service name in the UI |

## What you get

`@elysia/opentelemetry` makes, with no other code:

- one span per request (`GET /api/search`), and one per lifecycle phase (`Request`, `BeforeHandle`,
  `Handle`, `AfterHandle`, `AfterResponse`);
- one span per middleware hook, named by its function (`tenantOnRequest`, `etagOnAfterHandle`). Hooks
  written as arrow functions show up as `anonymous`, so every global hook in `src/middleware/` is a
  named function.

What the plugin cannot see is our own code inside a handler, and work that runs outside any request.
`bun:sqlite` has no OpenTelemetry instrumentation. So the slow paths are wrapped with `span()` from
`src/telemetry/otel.ts`:

| Span | Where |
|---|---|
| `search.handleSearch`, `search.tenant` | the two search paths |
| `entities.rerankSignals`, `entities.replaceLinks` | entity ranking and links |
| `pointers.query`, `pointers.replace`, `pointers.remove` | pointer index |
| `health.db`, `health.vector`, `health.vectorServer`, `health.plugins`, `health.embedder`, `health.entityCoverage`, `health.subsystems` | each part of `/api/health` |
| `stats.handleStats` | `/api/stats` |
| `worker.thaiNer` (`thaiNer.pending`, `thaiNer.model`, `thaiNer.write`), `worker.pointerBackfill` | background jobs, each its own trace |

`span()` uses the plain OpenTelemetry API. With tracing off no SDK is registered and it only calls
the function. Add one around anything new that might be slow:

```ts
import { span } from '../telemetry/otel.ts';
const rows = span('vault.scan', () => scanVault(dir), { dir });
```

It does not use the plugin's `record()`, which ends its span twice from 1.4.7 on
(elysiajs/opentelemetry#88, still open).

## Stalls of the server thread

With tracing on, a 50 ms tick records an `eventLoop.blocked` span for every stall of the server thread longer
than `ORACLE_OTEL_LOOP_BLOCK_MS` (100 ms), placed where it happened, with `block.ms`. Overlay it on the other
spans of that moment to see what did it. On the test hub this found the counts behind `/api/health`
(6-15 s per stall). They now run on `src/db/count-worker.ts`: `/api/health` p95 0.71 s -> 0.13 s.

## Reading a trace

A slow request whose `Handle` span has no slow child is waiting on something that is not traced.
If a background job's span (say `worker.thaiNer`) overlaps it, that job held the event loop: the
server runs on one thread, so a synchronous scan in a job makes every request look slow. That is how
the 75 s and 90 s `/api/health` stalls in docs/thai-nlp.md happened.

Cheaper tools, when a full trace is too much:

- `scripts/bench-middleware.ts`: per-middleware cost via Elysia's `.trace()` (all of them: ~34 us/request).
- `scripts/bench-modules.ts`: one table of every module's speed on real data.
- `GET /api/metrics`: request counts, average and max time.
