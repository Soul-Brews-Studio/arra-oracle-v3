/**
 * Indexer daemon HTTP API — Elysia plugin (M3 of the indexer-CLI design).
 *
 * Ported from alpha's Hono `src/indexer/api.ts`. Same routes, same response
 * shapes, same status codes. The daemon entrypoint (`src/indexer/daemon.ts`)
 * wires the real db / models / event bus / shutdown primitives via the
 * `daemonApiPlugin(deps)` factory; tests wire mocks.
 *
 * The routes are one file each (health.ts, job-enqueue.ts, jobs-list.ts, events.ts, drain.ts), listed by
 * routes.gen.ts. This file lists none: it only keeps the plugin's `name: 'indexer-daemon'` around them.
 *
 * Same trust model as Ollama — bind to 127.0.0.1 only at the daemon layer.
 *
 * Design: ψ/lab/indexer-cli/DESIGN.md (M3).
 */

import { Elysia } from 'elysia';
import type { DaemonApiDeps } from './deps.ts';
import { createRoutes } from './routes.gen.ts';

export { makeEventBus, type DaemonApiDeps, type EventBus } from './deps.ts';

/**
 * Build the Elysia plugin for the daemon API. Returns a plugin (Elysia
 * instance), not a function to call later — pass `deps` once at boot, then
 * `.use(daemonApiPlugin(deps))`.
 */
export function daemonApiPlugin(deps: DaemonApiDeps) {
  return new Elysia({ name: 'indexer-daemon' }).use(createRoutes(deps));
}
