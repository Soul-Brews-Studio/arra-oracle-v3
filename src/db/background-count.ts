// The server side of src/db/count-worker.ts, plus the cache rule both health counts use:
//   - known and fresh: return it;
//   - known and stale: return it, recount on the worker once (not once per request);
//   - never counted: return `pending` and count on the worker.
// Nothing is counted on the server thread. An in-memory database has no file to share with a worker, and
// ORACLE_COUNT_WORKER=0 turns the worker off: then the count runs here (tests, tiny setups).
import type { Database } from 'bun:sqlite';
import type { CountKind } from './count-worker.ts';

type Entry<T> = { at: number; value: T; refreshing?: boolean };
let worker: Worker | undefined, nextId = 0;
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();

export function workerAvailable(sqlite: Database): boolean {
  const path = sqlite.filename;
  return Boolean(path) && path !== ':memory:' && process.env.ORACLE_COUNT_WORKER !== '0';
}

export function countOnWorker<T>(kind: CountKind, sqlite: Database, tenantId?: string, arg?: unknown): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./count-worker.ts', import.meta.url).href);
    worker.unref();
    worker.onmessage = (event: MessageEvent<{ id: number; value?: unknown; error?: string }>) => {
      const pending = waiting.get(event.data.id);
      waiting.delete(event.data.id);
      if (event.data.error === undefined) pending?.resolve(event.data.value);
      else pending?.reject(new Error(event.data.error));
    };
  }
  const id = ++nextId;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
    worker!.postMessage({ id, kind, path: sqlite.filename, tenantId, arg });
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
