/**
 * What every change of a LanceDB folder shares (#3436, #3458): one writer at a time across processes, and nothing of a
 * removed row left in old versions. The step that changes a private space's table and the shared store's adapter
 * use the same two functions.
 */
import { Database } from 'bun:sqlite';
import path from 'node:path';
import type { Table } from '@lancedb/lancedb';
import { VectorStoreUnavailable } from './store-unavailable.ts';

export const LOCK_WAIT_MS = 15_000;

/** The write lock of an empty SQLite file: it holds between processes, and the system lets go of it when its process dies. */
export async function underLock<T>(dir: string, work: () => Promise<T>, waitMs = LOCK_WAIT_MS): Promise<T> {
  const file = new Database(path.join(dir, 'change.lock'), { create: true });
  try {
    file.exec('PRAGMA busy_timeout = 0');
    for (const end = Date.now() + waitMs; ;) {
      try { file.exec('BEGIN IMMEDIATE'); break; } catch (error) {
        if ((error as { code?: string }).code !== 'SQLITE_BUSY') throw error;
        if (Date.now() > end) throw new VectorStoreUnavailable('the vector store is busy with another write');
      }
      await Bun.sleep(20);
    }
    return await work();
  } finally { file.close(); }
}

/**
 * Takes removed and replaced rows off the disk. LanceDB rewrites a data file that stands alone only when more than a tenth
 * of it is deleted, but it always joins two small ones: writing one kept row again makes the second.
 */
export async function prune(table: Table): Promise<void> {
  const [kept] = await table.query().select(['id', 'metadata']).limit(1).toArray();
  if (kept) await table.update({ where: idIn([kept.id]), values: { metadata: kept.metadata } });
  await table.optimize({ cleanupOlderThan: new Date() });
}

export const idIn = (ids: string[]): string => `id IN (${ids.map((id) => `'${id.replaceAll("'", "''")}'`).join(', ')})`;
