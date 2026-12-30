/**
 * What the index knows of a note and its file does not say: how often it was used and when last, since when it is known, what an agent put in its place. A note
 * that is read anew has none of it, so it is written down before and given back after.
 */
import { sqlite } from '@/db/index.ts';
import { DUP_REASON, releaseMarksTo } from '@/indexer/duplicate-marks.ts';

const USE = 'usage_count, last_accessed_at, created_at, previous_tier, archived_at', MARK = 'superseded_by, superseded_at, superseded_reason';

/** Call it while the rows are there. What it answers gives everything back to the rows that have the same ids later. */
export function keepWhatNoFileKnows(ids: string[]): () => void {
  sqlite.exec(`CREATE TEMP TABLE was AS SELECT id, ${USE}, ${MARK} FROM oracle_documents WHERE 0`);
  sqlite.query('INSERT INTO was SELECT id, ' + `${USE}, ${MARK} FROM oracle_documents WHERE id IN (SELECT value FROM json_each(?))`).run(JSON.stringify(ids));
  sqlite.exec('CREATE UNIQUE INDEX temp.was_id ON was (id)');
  return () => sqlite.transaction(() => {
    sqlite.exec(`UPDATE oracle_documents SET (${USE}) = (SELECT ${USE} FROM was WHERE was.id = oracle_documents.id) WHERE id IN (SELECT id FROM was)`);
    // That one of two equal notes stands for both is found anew by reading, and only a note that nothing replaced may do so.
    const marked = sqlite.query('SELECT id FROM was WHERE coalesce(superseded_by, superseded_at) IS NOT NULL AND superseded_reason IS NOT ?').all(DUP_REASON);
    const list = (marked as Array<{ id: string }>).map((row) => row.id);
    releaseMarksTo(sqlite, list);
    sqlite.query(`UPDATE oracle_documents SET (${MARK}) = (SELECT ${MARK} FROM was WHERE was.id = oracle_documents.id)
      WHERE id IN (SELECT value FROM json_each(?))`).run(JSON.stringify(list));
    sqlite.exec('DROP TABLE was');
  })();
}
