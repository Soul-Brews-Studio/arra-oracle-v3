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

/** How long a write waits for the store's lock. An object, so a test can shorten it. */
export const lockWait = { ms: 15_000 };

export const changeLanceTable = (spec: LanceStoreSpec, change: LanceChange): Promise<void> => safely('the vector store could not be changed', async () => {
  assertStoresMayOpen();
  assertNotProductionDb(spec.dir, realProductionDataDir());
  // No folder: nothing was ever written. With one, a first write may be under way: whether there is a table is asked under the lock.
  if (change.rows.length === 0 && !fs.existsSync(spec.dir)) return change.done(change.gone);
  await underStoreLock(spec.dir, async () => {
    const still = change.still([...change.rows.map(({ id }) => id), ...change.gone]);
    const rows = change.rows.filter(({ id }) => still.has(id)).map((row) => ({ ...row, metadata: JSON.stringify({ tenant_id: change.stamp }) }));
    const gone = change.gone.filter((id) => still.has(id));
    if (rows.length && !hasTable(spec)) await createTable(spec, rows);
    else if ((rows.length || gone.length) && hasTable(spec)) await changeTable(spec, change.stamp, rows, gone);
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
  // Not `mode: 'overwrite'`: that prints the folder's path. What a cut-off first write left is not in the way.
  try { (await db.createTable(spec.collection, rows)).close(); } finally { db.close(); }
}

/** A table without a finished version is one whose first write was cut off (a `.manifest#1` staging file is none): nothing in it can be read. */
function hasTable({ dir, collection }: LanceStoreSpec): boolean {
  try { return fs.readdirSync(path.join(dir, `${collection}.lance`, '_versions')).some((name) => /^\d+\.manifest$/.test(name)); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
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

/** Runs `work` while nothing else writes to this store, in this process or another; the folders are made when missing. */
export async function underStoreLock<T>(dir: string, work: () => Promise<T>): Promise<T> {
  assertStoresMayOpen();
  assertNotProductionDb(dir, realProductionDataDir());
  makeFolders(dir);
  return underLock(dir, work);
}

/** The write lock of an empty SQLite file: it holds between processes, and the system lets go of it when its process dies. */
async function underLock<T>(dir: string, work: () => Promise<T>): Promise<T> {
  const file = new Database(path.join(dir, 'change.lock'), { create: true });
  try {
    file.exec('PRAGMA busy_timeout = 0');
    for (const end = Date.now() + lockWait.ms; ;) {
      try { file.exec('BEGIN IMMEDIATE'); break; } catch (error) {
        if ((error as { code?: string }).code !== 'SQLITE_BUSY') throw error;
        if (Date.now() > end) throw new VectorStoreUnavailable(`the vector store is busy: ${holderOf(dir)}`);
      }
      await Bun.sleep(20);
    }
    fs.writeFileSync(holderFile(dir), JSON.stringify({ pid: process.pid, who: whoAmI(), since: new Date().toISOString() }), { mode: 0o600 });
    return await work();
  } finally { file.close(); }
}

/** Who took the lock last, for whoever waits in vain: a process id, a command and a time. */
const holderFile = (dir: string): string => path.join(dir, 'change.lock-holder');
function whoAmI(): string {
  const at = process.argv.indexOf('private-store');
  return at < 0 ? 'the server or another process' : `private-store ${(process.argv[at + 1] ?? '').replace(/[^a-z-]/g, '')}`;
}
function holderOf(dir: string): string {
  try {
    const { pid, who, since } = JSON.parse(fs.readFileSync(holderFile(dir), 'utf8'));
    return `held by process ${Number(pid)} (${String(who)}) since ${String(since)}`;
  } catch { return 'another write holds it'; }
}

const idIn = (ids: string[]): string => `id IN (${ids.map((id) => `'${id.replaceAll("'", "''")}'`).join(', ')})`;
