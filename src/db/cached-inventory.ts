// Reads the document totals of src/db/document-inventory.ts without counting on the server thread:
//   - counted within the TTL: the cached value;
//   - older: the cached value now, and one recount on the count worker behind it;
//   - never counted: wait for the worker. The request waits, the thread does not, so other requests keep flowing.
// Without a worker (an in-memory database, ORACLE_COUNT_WORKER=0) it counts here and live, as it always did.
import path from 'node:path';
import { sqlite } from './index.ts';
import { countOnWorker, workerAvailable } from './background-count.ts';
import type { CountKind } from './count-worker.ts';
import { buildMap3dBody } from './map3d-body.ts';
import { map3dOnDisk, readMap3dDisk, writeMap3dDisk } from './map3d-disk.ts';
import { onMap3dStale } from './map3d-stale.ts';
import { readOracleActivity, type OracleActivity } from './oracle-activity.ts';
import { countDocsBySource, countDocumentInventory, countFilesByType, countSpace, type DocumentInventory, type SpaceCounts } from './document-inventory.ts';

const TTL_MS = Number(process.env.ORACLE_INVENTORY_TTL_MS ?? 30_000);
/** at: when the value was last checked (the TTL runs from it); born: when that value was built; onDisk: map3d, its file was written. */
type Entry = { at: number; born?: number; onDisk?: boolean; value?: unknown; next?: Promise<unknown> };
const cache = new Map<string, Entry>();
// The file is part of the key: tests point the server at a new database without restarting it.
const keyOf = (kind: CountKind, tenantId?: string, arg?: string) => `${sqlite.filename}|${kind}|${tenantId ?? '*'}|${arg ?? ''}`;

function cachedOnWorker<T>(kind: CountKind, tenantId?: string, arg?: string, ttlMs = TTL_MS, keep?: (value: T, entry: Entry) => void): Promise<T> {
  const key = keyOf(kind, tenantId, arg);
  let entry = cache.get(key);
  if (!entry) cache.set(key, (entry = { at: -Infinity }));
  const e = entry;
  if (Date.now() - e.at >= ttlMs && !e.next) {
    e.next = countOnWorker<T>(kind, sqlite, tenantId, arg)
      .then((value) => { e.value = value; e.at = e.born = Date.now(); if (cache.get(key) === e) keep?.(value, e); return value; })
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

// The globe moves slowly and costs a 52 MB rebuild, so it is kept for 30 minutes, as the old in-process cache did.
const MAP3D_TTL_MS = 30 * 60 * 1000;

// Notes were removed by this process: forget the map, and a build still running keeps nothing (its entry is not the cached one).
onMap3dStale((dbFile, tenantId) => {
  if (path.resolve(dbFile) === path.resolve(sqlite.filename)) cache.delete(keyOf('map3dBody', tenantId));
});

/** GET /api/map3d's JSON text for one tenant (null: the whole index), built on the worker's scan lane. After a
 *  restart the last build kept on disk (map3d-disk.ts) answers first, and the worker rebuilds behind it. */
export function map3dBody(tenantId: string | null): Promise<string> {
  if (!workerAvailable(sqlite)) return Promise.resolve(buildMap3dBody(sqlite, tenantId));
  const tenant = tenantId ?? undefined, key = keyOf('map3dBody', tenant), file = sqlite.filename;
  // Another process removed notes (an index run, `notes`): it took the file away, so the copy in memory goes too.
  if (cache.get(key)?.onDisk && !map3dOnDisk(file, tenant)) cache.delete(key);
  if (!cache.has(key)) {
    const kept = readMap3dDisk(file, tenant);
    // at -Infinity: served now, rebuilt at once (the code or the index may have moved since it was written)
    if (kept) cache.set(key, { at: -Infinity, born: kept.at, value: kept.body, onDisk: true });
  }
  return cachedOnWorker<string>('map3dBody', tenant, undefined, MAP3D_TTL_MS, (body, entry) => {
    entry.onDisk = false; // until the new file is in place
    void writeMap3dDisk(file, tenant, body, () => cache.get(key) === entry).then((written) => { entry.onDisk = written; });
  });
}

/** When the map3d body being served was built (ms since epoch): GET /api/map3d's computed_at and ETag follow it. */
export function map3dBuiltAt(tenantId: string | null): number | undefined {
  return cache.get(keyOf('map3dBody', tenantId ?? undefined))?.born;
}

/** Distinct files per type for one tenant (null: the whole index), counted on the count lane. */
export function filesByType(tenantId: string | null): Promise<Record<string, number>> {
  if (!workerAvailable(sqlite)) return Promise.resolve(countFilesByType(sqlite, tenantId ?? undefined));
  return cachedOnWorker<Record<string, number>>('filesByType', tenantId ?? undefined);
}

/** GET /api/oracles' identities and projects for one tenant and window, on the scan lane, kept a minute. */
export function oracleActivity(tenantId: string | null, hours: number): Promise<OracleActivity> {
  if (!workerAvailable(sqlite)) return Promise.resolve(readOracleActivity(sqlite, tenantId ?? undefined, hours));
  return cachedOnWorker<OracleActivity>('oracleActivity', tenantId ?? undefined, String(hours), 60_000);
}
