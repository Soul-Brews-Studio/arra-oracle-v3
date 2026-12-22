/**
 * How the rows of a shared LanceDB collection change (#3458): one writer at a time across processes, a caller's check run
 * under that lock over what is stored (the lancedb form of the sqlite-vec guarded write), and old versions pruned once a row
 * was removed or replaced. Embedding happens before the lock: these functions take ready rows.
 */
import fs from 'node:fs';
import type { Table } from '@lancedb/lancedb';
import type { StoredGuard } from '../adapter.ts';
import type { VectorDocument } from '../types.ts';
import { idIn, prune, underLock } from '../lance-lock.ts';
import type { LanceRow } from './lancedb-rows.ts';
import { metadataByIds } from './lancedb-read.ts';

const DELETE_CHUNK = 500;
/** As long as host.vector waits for its own lock: a bulk run takes and releases this one per batch. */
export const SHARED_LOCK_WAIT_MS = 120_000;

/** A remote URI has no folder to lock, so it has no guarded write either. */
export const isLocalStore = (dbPath: string): boolean => !dbPath.includes('://');

export async function writeLocked<T>(dbPath: string, work: () => Promise<T>): Promise<T> {
  if (!isLocalStore(dbPath)) return work();
  fs.mkdirSync(dbPath, { recursive: true });
  return underLock(dbPath, work, SHARED_LOCK_WAIT_MS);
}

/** A new collection has the columns of its first row and then none: the model of the existing adapter. */
export async function createEmpty(db: any, name: string, dimensions: number): Promise<any> {
  const table = await db.createTable(name, [{ id: '__init__', text: '', metadata: '{}', vector: new Array(dimensions).fill(0) }]);
  await table.delete('id = "__init__"');
  return table;
}

/** One row per id, the last one wins, as in a store that writes them one after another. */
export const lastById = (docs: VectorDocument[]): VectorDocument[] => [...new Map(docs.map((doc) => [doc.id, doc])).values()];

/** What is stored under `ids`, asked once under the lock, and the guard run over that. */
async function checked(table: Table, ids: string[], guard?: StoredGuard): Promise<number> {
  const stored = await metadataByIds(table, ids);
  const asked = new Set(ids);
  const byId = new Map(stored.ids.map((id, i) => [id, stored.metadatas[i]]));
  guard?.((wanted) => {
    if (wanted.some((id) => !asked.has(id))) throw new Error('the guard asked for an id this write does not name; nothing was written');
    const held = wanted.filter((id) => byId.has(id));
    return { ids: held, metadatas: held.map((id) => byId.get(id)) };
  });
  return byId.size;
}

export async function upsertRows(table: Table, rows: LanceRow[], guard?: StoredGuard): Promise<void> {
  const replaced = await checked(table, rows.map((row) => row.id), guard);
  await table.mergeInsert('id').whenMatchedUpdateAll().whenNotMatchedInsertAll().execute(rows as unknown as Record<string, unknown>[]);
  if (replaced > 0) await prune(table);
}

export async function removeRows(table: Table, ids: string[], guard?: StoredGuard): Promise<void> {
  if (await checked(table, ids, guard) === 0) return;
  // One commit per chunk, not per id: a per-id loop is what grew the entity sidecar to ~200k versions (BL-503).
  for (let i = 0; i < ids.length; i += DELETE_CHUNK) await table.delete(idIn(ids.slice(i, i + DELETE_CHUNK)));
  await prune(table);
}

export async function replaceRows(table: Table, rows: LanceRow[]): Promise<void> {
  if (rows.length === 0) await table.delete('id IS NOT NULL');
  else await table.add(rows as unknown as Record<string, unknown>[], { mode: 'overwrite' });
  await prune(table);
}
