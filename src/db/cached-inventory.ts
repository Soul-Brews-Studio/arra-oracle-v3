// Reads the document totals of src/db/document-inventory.ts without counting on the server thread:
//   - counted within the TTL: the cached value;
//   - older: the cached value now, and one recount on the count worker behind it;
//   - never counted: wait for the worker. The request waits, the thread does not, so other requests keep flowing.
// Without a worker (an in-memory database, ORACLE_COUNT_WORKER=0) it counts here and live, as it always did.
import { sqlite } from './index.ts';
import { countOnWorker, workerAvailable } from './background-count.ts';
import type { CountKind } from './count-worker.ts';
import { countDocsBySource, countDocumentInventory, countSpace, type DocumentInventory, type SpaceCounts } from './document-inventory.ts';

const TTL_MS = Number(process.env.ORACLE_INVENTORY_TTL_MS ?? 30_000);
type Entry = { at: number; value?: unknown; next?: Promise<unknown> };
const cache = new Map<string, Entry>();

function cachedOnWorker<T>(kind: CountKind, tenantId?: string, arg?: string): Promise<T> {
  // The file is part of the key: tests point the server at a new database without restarting it.
  const key = `${sqlite.filename}|${kind}|${tenantId ?? '*'}|${arg ?? ''}`;
  let entry = cache.get(key);
  if (!entry) cache.set(key, (entry = { at: -Infinity }));
  const e = entry;
  if (Date.now() - e.at >= TTL_MS && !e.next) {
    e.next = countOnWorker<T>(kind, sqlite, tenantId, arg)
      .then((value) => { e.value = value; e.at = Date.now(); return value; })
      .finally(() => { e.next = undefined; });
    // A failed recount leaves the old value in place; only a caller with nothing cached sees the error.
    if (e.value !== undefined) e.next.catch(() => {});
  }
  return e.value !== undefined ? Promise.resolve(e.value as T) : (e.next as Promise<T>);
}

/** Document totals for one tenant, or for the whole index when tenantId is null. */
export function documentInventory(tenantId: string | null): Promise<DocumentInventory> {
  if (!workerAvailable(sqlite)) return Promise.resolve(countDocumentInventory(sqlite, tenantId ?? undefined));
  return cachedOnWorker<DocumentInventory>('documentInventory', tenantId ?? undefined);
}

/** Live documents per type in one Studio space (GET /api/stats?space=). */
export function spaceInventory(space: string): Promise<SpaceCounts> {
  if (!workerAvailable(sqlite)) return Promise.resolve(countSpace(sqlite, space));
  return cachedOnWorker<SpaceCounts>('spaceCounts', undefined, space);
}

/** Live documents per source (`self`, `hub:<name>`) for one tenant: the Studio header's space switcher. */
export function sourceInventory(tenantId: string): Promise<Record<string, number>> {
  if (!workerAvailable(sqlite)) return Promise.resolve(countDocsBySource(sqlite, tenantId));
  return cachedOnWorker<Record<string, number>>('sourceCounts', tenantId);
}
