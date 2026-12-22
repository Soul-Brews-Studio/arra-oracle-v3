/**
 * Leaves exactly one version of a LanceDB table, so that a removed row is on no version and in no data file (#3458).
 *
 * The caller must hold the lock of the store's folder, against every writer: the cutoff lies in the future, so every version but
 * the newest goes, also one that another writer's commit or a reader of an older version still relies on. A reader in the middle
 * of a query on such a version gets an error (never other rows) and has to look at the newest version again.
 */
import type { Table } from '@lancedb/lancedb';

/**
 * In the future on purpose. The library turns this date into an AGE with a second reading of the clock: with `new Date()` a
 * millisecond between the two keeps the version that compaction wrote on its way, which still names the old data file, and
 * optimize() resolves all the same.
 */
const AHEAD_MS = 60_000;
const TRIES = 3;

/** `deleteUnverified` also takes files that no version names (a cut-off commit's). */
export async function pruneToNewest(table: Pick<Table, 'optimize' | 'listVersions'>, options: { deleteUnverified?: boolean } = {}): Promise<void> {
  let left = 0;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    await table.optimize({ cleanupOlderThan: new Date(Date.now() + AHEAD_MS), ...(options.deleteUnverified && { deleteUnverified: true }) });
    left = (await table.listVersions()).length;
    if (left === 1) return;
  }
  throw new Error(`old versions of the table are still on disk after ${TRIES} prunes (${left} left): removed rows may still be in them`);
}
