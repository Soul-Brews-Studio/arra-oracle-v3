/** The last step of the move: the vectors of private notes go out of every store, on this disk and configured elsewhere. */
import { Database } from 'bun:sqlite';
import { vectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import { cleanVectorFiles } from './vector-clean.ts';
import type { VectorFiles } from './vector-files.ts';

export const LANCE_NOTE = (dirs: string[]) => `LanceDB (${dirs.join(', ')}): the vectors are gone from the tables and their old versions. Bytes of the text may stay in a data file that also holds other rows until the model is built again.`;

/**
 * What a store does not answer for stays written down, and /api/health counts it. `again`: the same move once more, which finishes it. `asServer`: given when the
 * move ran on a data dir by its name; the command that also asks the stores its settings name.
 */
export async function removeVectors(dbPath: string, root: string, files: VectorFiles, again: string, asServer?: string): Promise<number> {
  const db = new Database(dbPath, { readwrite: true });
  db.exec('PRAGMA busy_timeout = 5000');
  let why = '';
  try {
    try {
      const { removed, lance } = await cleanVectorFiles(db, root, files);
      if (removed) console.log(`Vectors removed from the stores on this disk: ${removed}. They are not in the backup: an index run can make them again.`);
      if (lance.length) console.log(LANCE_NOTE(lance));
    } catch (error) { why = error instanceof Error ? error.message : String(error); }
    const pending = vectorsToRemove(db).length;
    if (!pending) { if (why) console.error(`NOT FINISHED: ${why}. Then run: ${again}`); return why ? 1 : 0; }
    if (asServer && !why) { console.log(`A store that is not in that data dir was not asked about ${pending} removed row(s). If its vector-server.json names one, run: ${asServer}`); return 0; }
    if (!why) try { why = await askConfigured(db); } catch (error) { why = error instanceof Error ? error.message : String(error); }
    const left = vectorsToRemove(db).length;
    if (!left) return 0;
    console.error(`NOT FINISHED: the notes are moved, but the vectors of ${left} removed copy row(s), with their text, may still be in a vector store${why ? ` (${why})` : ''}. They are written down. When the store answers, run: ${again}`);
    return 1;
  } finally { db.close(); }
}

/** The stores of vector-server.json, which may be on another machine. A store that is not made yet holds nothing, and is not made here. */
async function askConfigured(sqlite: Database): Promise<string> {
  const { LANCEDB_DIR, VECTORS_DB_PATH } = await import('@/config.ts');
  const { createVectorStoreForModel, getEmbeddingModels } = await import('@/vector/factory.ts');
  const { runPurgePrivate } = await import('@/cli/commands/vectors-purge-private.ts');
  const { dryRunModels } = await import('@/cli/commands/vectors-dry-run.ts');
  const { kept } = dryRunModels(getEmbeddingModels(), { sqliteVec: VECTORS_DB_PATH, lancedb: LANCEDB_DIR });
  const done = await runPurgePrivate({ sqlite, models: kept as never, createStore: createVectorStoreForModel, apply: true, onlyRemoved: true });
  return done.refused ?? '';
}
