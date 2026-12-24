/** The inner half of `arra again`: runs in a process of its own whose data folder is the copy. Prints `step ...` lines and, last, what came of it as JSON. */
import { Database } from 'bun:sqlite';
import { db, sqlite } from '@/db/index.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { quietly } from './app.ts';
import { folders, readFolders } from './folders.ts';
import { writeVectors } from './meaning.ts';

export interface Again { before: number; after: number; told: number; missing: string[]; fresh: number; vectors: number }
const files = (from: Pick<Database, 'query'>) => new Set((from.query('SELECT DISTINCT source_file AS f FROM oracle_documents').all() as Array<{ f: string }>).map((row) => row.f));

if (import.meta.main) {
  const old = process.env.ARRA_AGAIN === 'copy' ? files(sqlite) : new Set<string>();
  const kept = sqlite.query('SELECT id, usage_count, last_accessed_at, created_at FROM oracle_documents WHERE created_by = \'mine\'').all() as Array<{ id: string; usage_count: number; last_accessed_at: number | null; created_at: number }>;
  removeDocuments({ sqlite, db }, kept.map((row) => row.id));
  sqlite.exec('DELETE FROM vector_index_manifest');
  console.log('step reading');
  const read = await quietly(() => readFolders(true)), give = sqlite.query('UPDATE oracle_documents SET usage_count = ?2, last_accessed_at = ?3, created_at = ?4 WHERE id = ?1');
  sqlite.transaction(() => { for (const row of kept) give.run(row.id, row.usage_count, row.last_accessed_at, row.created_at); })();
  const now = files(sqlite), { written } = await writeVectors((line) => console.log(`step ${line}`));
  sqlite.exec('ANALYZE'); // without its counts SQLite reads the index of tenants instead of the one of files: 58 s for 20,000 notes
  sqlite.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const told = (sqlite.query("SELECT count(DISTINCT source_file) AS n FROM oracle_documents WHERE created_by <> 'mine'").get() as { n: number }).n;
  console.log(JSON.stringify({ before: old.size, after: now.size, told, missing: [...old].filter((name) => !now.has(name)), fresh: [...now].filter((name) => !old.has(name)).length, vectors: written, folders: folders().length, away: read.filter((one) => one.away).length }));
}
