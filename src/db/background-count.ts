// The server side of src/db/count-worker.ts, plus the cache rule both health counts use:
//   - known and fresh: return it;
//   - known and stale: return it, recount on the worker once (not once per request);
//   - never counted: return `pending` and count on the worker.
// Nothing is counted on the server thread. An in-memory database has no file to share with a worker, and
// ORACLE_COUNT_WORKER=0 turns the worker off: then the count runs here (tests, tiny setups).
import type { Database } from 'bun:sqlite';
import type { CountKind } from './count-worker.ts';

type Entry<T> = { at: number; value: T; refreshing?: boolean };
type Lane = 'scan' | 'count' | 'map3d';
const workers = new Map<Lane, Worker>();
let nextId = 0;
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();

// A worker answers one message at a time. Scans that read a big column of every row get their own worker, so a quick
// count never queues behind one: on a 524k-document index the concept scan took 56 s cold, and /api/stats waited
// behind it until Bun closed the idle connection (2026-12-07).
const SCANS: ReadonlySet<CountKind> = new Set<CountKind>(['dashboardConcepts', 'entityCoverage', 'oracleActivity', 'privateNotesLeft']);
// The map3d globe has a lane of its own too: behind the 56 s concept scan, Planets got no answer before Bun closed
// the connection at ~12 s (2026-12-07).
export function laneFor(kind: CountKind): Lane {
  if (kind === 'map3dBody') return 'map3d';
  return SCANS.has(kind) ? 'scan' : 'count';
}

export function workerAvailable(sqlite: Database): boolean {
  const path = sqlite.filename;
  return Boolean(path) && path !== ':memory:' && process.env.ORACLE_COUNT_WORKER !== '0';
}

/** With the environment as it is now. By itself a worker gets the one the process was started with, and refuses at its first import what was set right since. */
export const startCountWorker = (): Worker => new Worker(new URL('./count-worker.ts', import.meta.url).href, { env: { ...process.env } as Record<string, string> });

function workerFor(lane: Lane): Worker {
  let worker = workers.get(lane);
  if (worker) return worker;
  worker = startCountWorker();
  worker.unref();
  worker.onmessage = (event: MessageEvent<{ id: number; value?: unknown; error?: string }>) => {
    const pending = waiting.get(event.data.id);
    waiting.delete(event.data.id);
    if (event.data.error === undefined) pending?.resolve(event.data.value);
    else pending?.reject(new Error(event.data.error));
  };
  workers.set(lane, worker);
  return worker;
}

export function countOnWorker<T>(kind: CountKind, sqlite: Database, tenantId?: string, arg?: unknown): Promise<T> {
  const worker = workerFor(laneFor(kind));
  const id = ++nextId;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
    worker.postMessage({ id, kind, path: sqlite.filename, tenantId, arg, spaces: process.env.ORACLE_PRIVATE_SPACES ?? '' });
  });
}

export function backgroundCached<T>(opts: {
  cache: Map<string, Entry<T>>; key: string; ttlMs: number; now: number; sqlite: Database;
  pending: T; countHere: () => T; countThere: () => Promise<T>; wrap?: (run: () => Promise<T>) => Promise<T>;
}): T {
  const { cache, key, ttlMs, now, sqlite } = opts;
  const hit = cache.get(key);
  if (!workerAvailable(sqlite)) {
    if (hit && now - hit.at < ttlMs) return hit.value;
    const value = opts.countHere();
    cache.set(key, { at: now, value });
    return value;
  }
  const entry = hit ?? { at: -Infinity, value: opts.pending };
  if (!hit) cache.set(key, entry);
  if (now - entry.at >= ttlMs && !entry.refreshing) {
    entry.refreshing = true;
    (opts.wrap ?? ((run) => run()))(opts.countThere)
      .then((value) => cache.set(key, { at: Date.now(), value }))
      .catch(() => { entry.refreshing = false; });
  }
  return entry.value;
}
