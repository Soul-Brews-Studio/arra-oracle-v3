/**
 * The one way rows of a private space's LanceDB table change (#3436): under a lock that holds across processes, after a look
 * at whose rows they are, as one commit each for writes and removals, and with the old versions pruned, because a removed
 * vector stays on disk in them.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { Table } from '@lancedb/lancedb';
import { assertNotProductionDb, realProductionDataDir } from '@/db/production-db-guard.ts';
import { assertStoresMayOpen, checkOwnerOnly, modelRecordPath, openPrivateTable, safely, type LanceStoreSpec } from './lance-store.ts';
import { VectorStoreUnavailable } from './store-unavailable.ts';

export interface LanceChange {
  /** The space these rows belong to: written on each, and required of every row that is replaced or removed. */
  stamp: string;
  rows: Array<{ id: string; vector: number[] }>;
  gone: string[];
  /** Asked under the lock: which of these ids this change is still the newest for. */
  still(ids: string[]): Set<string>;
  /** Called under the lock when the change is on disk. */
  done(ids: string[]): void;
}

const LOCK_WAIT_MS = 15_000;

export const changeLanceTable = (spec: LanceStoreSpec, change: LanceChange): Promise<void> => safely('the vector store could not be changed', async () => {
  assertStoresMayOpen();
  assertNotProductionDb(spec.dir, realProductionDataDir());
  const table = path.join(spec.dir, `${spec.collection}.lance`);
  if (change.rows.length === 0 && !fs.lstatSync(table, { throwIfNoEntry: false })) return change.done(change.gone); // nothing was ever written
  makeFolders(spec.dir);
  await underLock(spec.dir, async () => {
    assertStoresMayOpen(); // again: the wait for the lock can outlast the server
    const still = change.still([...change.rows.map(({ id }) => id), ...change.gone]);
    const rows = change.rows.filter(({ id }) => still.has(id)).map((row) => ({ ...row, metadata: JSON.stringify({ tenant_id: change.stamp }) }));
    const gone = change.gone.filter((id) => still.has(id));
    const ready = hasTable(spec);
    // What a cut-off first write left can hold a removed note's vector, and a link would take this write elsewhere (the link
    // itself goes, never what it leads to). `mode: 'overwrite'` is no way round this: it prints the folder's path.
    if (!ready) fs.rmSync(table, { recursive: true, force: true });
    if (!ready && rows.length) await createTable(spec, rows);
    else if (ready && (rows.length || gone.length)) await changeTable(spec, change.stamp, rows, gone);
    change.done([...still]);
  });
});

async function changeTable(spec: LanceStoreSpec, stamp: string, rows: Array<Record<string, unknown> & { id: string }>, gone: string[]): Promise<void> {
  const table = await openPrivateTable(spec);
  const stored = await table.query().where(idIn([...rows.map(({ id }) => id), ...gone])).select(['metadata']).toArray();
  if (stored.some((row) => JSON.parse(row.metadata)?.tenant_id !== stamp)) throw new VectorStoreUnavailable('the vector store holds a row that is not of this space');
  if (rows.length) await table.mergeInsert('id').whenMatchedUpdateAll().whenNotMatchedInsertAll().execute(rows);
  if (gone.length) await table.delete(idIn(gone));
  await prune(table);
}

/**
 * Takes removed and replaced rows off the disk. LanceDB rewrites a data file that stands alone only when more than a tenth
 * of it is deleted, but it always joins two small ones: writing one kept row again makes the second.
 */
async function prune(table: Table): Promise<void> {
  const [kept] = await table.query().select(['id', 'metadata']).limit(1).toArray();
  if (kept) await table.update({ where: idIn([kept.id]), values: { metadata: kept.metadata } });
  await table.optimize({ cleanupOlderThan: new Date() });
}

/** The model record first: a table without one is refused, a record without a table is written again. */
async function createTable(spec: LanceStoreSpec, rows: Array<Record<string, unknown>>): Promise<void> {
  const record = modelRecordPath(spec.dir, spec.collection);
  fs.writeFileSync(`${record}.new`, JSON.stringify({ model: spec.model, dimensions: spec.embedder.dimensions }), { mode: 0o600 });
  fs.renameSync(`${record}.new`, record);
  const lancedb = await import('@lancedb/lancedb');
  const db = await lancedb.connect(spec.dir);
  try { (await db.createTable(spec.collection, rows)).close(); } finally { db.close(); }
}

/** A table without any version is one whose first write was cut off: it holds nothing that can be read. A staging file is none. */
function hasTable({ dir, collection }: LanceStoreSpec): boolean {
  try { return fs.readdirSync(path.join(dir, `${collection}.lance`, '_versions')).some((name) => name.endsWith('.manifest')); } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return false;
    throw error;
  }
}

/** The space's folder and the one above it, closed to other users; one that is there already is checked, never changed. */
function makeFolders(dir: string): void {
  for (const folder of [path.dirname(dir), dir]) {
    try { fs.mkdirSync(folder, { mode: 0o700 }); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    checkOwnerOnly([folder]);
  }
}

/** The write lock of an empty SQLite file: it holds between processes, and the system lets go of it when its process dies. */
async function underLock(dir: string, work: () => Promise<void>): Promise<void> {
  const file = new Database(path.join(dir, 'change.lock'), { create: true });
  try {
    file.exec('PRAGMA busy_timeout = 0');
    for (const end = Date.now() + LOCK_WAIT_MS; ;) {
      try { file.exec('BEGIN IMMEDIATE'); break; } catch (error) {
        if ((error as { code?: string }).code !== 'SQLITE_BUSY') throw error;
        if (Date.now() > end) throw new VectorStoreUnavailable('the vector store is busy with another write');
      }
      await Bun.sleep(20);
    }
    await work();
  } finally { file.close(); }
}

const idIn = (ids: string[]): string => `id IN (${ids.map((id) => `'${id.replaceAll("'", "''")}'`).join(', ')})`;
