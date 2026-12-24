/**
 * Takes the vectors of private notes out of the store files of this disk (vector-files.ts says which). The ids are written down
 * first (vectors-to-remove.ts), so a run that is killed here is finished by the next one. Then each file is rewritten: a deleted
 * row stays readable in the free pages of a SQLite file and in its -wal until then.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import { noteVectorsToRemove, vectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import type { EmbeddingProvider, VectorStoreAdapter } from '@/vector/types.ts';
import { playBack } from '@/cli/commands/vectors-dry-run.ts';
import { about, idsOf, judgeOf, leftInLance, leftInSqliteVec, vectorsIn, type Leftover, type Open, type VectorFiles } from './vector-files.ts';
import { tracesNaming } from './traces.ts';
import { privateNotes } from './strays.ts';

const noEmbedder = { name: 'none', dimensions: 1, embed: async () => { throw new Error('nothing is embedded here'); } } as unknown as EmbeddingProvider;

/** `open`: how a dry run looks into a SQLite store. Without it the run may write, and puts right first what a killed one left half written. */
export async function findVectors(sqlite: Database, root: string, files: VectorFiles, going: Iterable<string> = [], open?: Open): Promise<Leftover[]> {
  if (!open) each(files.sqliteVec, playBack);
  const judge = judgeFor(sqlite, root, going);
  return [...leftInSqliteVec(files.sqliteVec, judge, open), ...await leftInLance(files.lance, judge)];
}
export const judgeFor = (sqlite: Database, root: string, going: Iterable<string> = []) =>
  judgeOf(sqlite, () => privateNotes(sqlite, { root, traces: tracesNaming(sqlite), give: [], doubt: new Set() }), new Set(going));

export interface Cleaned { removed: number; /** LanceDB folders that lost rows: old bytes may stay there until the model is built again. */ lance: string[] }

export async function cleanVectorFiles(sqlite: Database, root: string, files: VectorFiles, onStep?: (step: 'deleted') => void): Promise<Cleaned> {
  const pending = vectorsToRemove(sqlite).length > 0;
  const found = await findVectors(sqlite, root, files);
  if (!found.length && !pending) return { removed: 0, lance: [] };
  sqlite.transaction(() => noteVectorsToRemove(sqlite, [...idsOf(found)])).immediate();
  for (const { engine, file, collection, ids } of found) {
    const store = await storeOf(engine, collection, file);
    try { await store.connect(); await store.deleteDocuments!(ids); await wiped(store); } catch (error) { throw about(file, error); } finally { await store.close(); }
  }
  onStep?.('deleted');
  each(files.sqliteVec, rewrite); // also when the rows went in a run that was killed before this
  const left = vectorsIn(await findVectors(sqlite, root, files));
  if (left) throw new Error(`${left} vector(s) are still in a store after they were deleted`);
  return { removed: vectorsIn(found), lance: [...new Set(found.filter(({ engine }) => engine === 'lancedb').map(({ file }) => file))] };
}

const each = (files: string[], step: (file: string) => void) => { for (const file of files) try { step(file); } catch (error) { throw about(file, error); } };

async function storeOf(engine: Leftover['engine'], collection: string, file: string): Promise<VectorStoreAdapter> {
  return engine === 'lancedb'
    ? new (await import('@/vector/adapters/lancedb.ts')).LanceDBAdapter(collection, file, noEmbedder)
    : new (await import('@/vector/adapters/sqlite-vec.ts')).SqliteVecAdapter(collection, file, noEmbedder);
}

/** LanceDB: the versions from before the delete go too. Asked twice, because the delete itself may have started a cleanup that keeps an hour. */
async function wiped(store: VectorStoreAdapter): Promise<void> {
  const cleanup = (store as { cleanupVersions?: (olderThanMs: number) => Promise<boolean> }).cleanupVersions?.bind(store);
  if (cleanup) { await cleanup(0); await cleanup(0); }
}

function rewrite(file: string): void {
  const { bavail, bsize } = fs.statfsSync(file), { size } = fs.statSync(file);
  if (bavail * bsize < size * 2.5) throw new Error(`Not enough free space to rewrite ${file} (it needs ${Math.ceil(size * 2.5 / 1e6)} MB): the deleted text is still in its free pages`);
  const db = new Database(file, { readwrite: true });
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('VACUUM');
    const wal = db.query('PRAGMA wal_checkpoint(TRUNCATE)').get() as { busy: number } | null;
    if (wal?.busy) throw new Error(`Another program has ${file} open: the deleted text is still in its -wal`);
  } finally { db.close(); }
}
