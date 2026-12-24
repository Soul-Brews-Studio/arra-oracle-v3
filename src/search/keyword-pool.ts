/**
 * The keyword leg of a search: the best parts of notes, or the best FILES and the best parts together (#3466).
 *
 * The list shows one row per file, so a pool of the best 200 PARTS held 46 files for a common word and hid the other files that
 * match. `perFile` puts the best part of each of the best files in the pool, and keeps the best parts beside them: the meaning
 * search can find another part of a file than its best keyword part, and the two meet in the fusion only when that part is in
 * the pool. The list keeps one row per file after the fusion (one-per-file.ts).
 * The parts are walked best first, by row number and without their text, until the pool is full: a few hundred rows of hundreds
 * of thousands when the matches spread over many files, never more than RANKED_PARTS. The text is read for the chosen ones only.
 * `place` is where a part stands among ALL ranked parts (0 = best). The fusion scores by place, so a part scores the same in
 * this pool as in a pool of parts.
 */
import type { Database, SQLQueryBindings } from 'bun:sqlite';
import { FTS_COUNT_CAP } from './fts-count.ts';
import { FTS_MATCH_CONTENT } from './fts-lookup.ts';
import { openRows } from '@/indexer/closed-notes.ts';

export const RANKED_PARTS = FTS_COUNT_CAP;
const COLUMNS = `f.id, ${FTS_MATCH_CONTENT} AS content, d.type, d.source_file, d.concepts, d.project`;

type Ranked = { part: number; score: number; id: string; source_file: string | null };

/** The parts of the file pool: the best part of each of the best `size` files, and the best `size` parts. Best first. */
function bestParts(sqlite: Database, filterSql: string, params: SQLQueryBindings[], size: number) {
  // Ordered by rank alone: FTS5 then walks its own ranking, and equal ranks come in row order.
  const walk = sqlite.prepare(`SELECT f.rowid AS part, rank AS score, d.id, d.source_file FROM oracle_fts f
    JOIN oracle_fts_content c ON c.id = f.rowid JOIN oracle_documents d ON d.id = c.c0
    WHERE oracle_fts MATCH ? AND ${filterSql}${openRows(sqlite)} ORDER BY rank LIMIT ${RANKED_PARTS}`);
  const chosen = new Map<number, { score: number; place: number }>();
  const files = new Set<string>();
  let place = 0;
  try {
    for (const row of walk.iterate(...params) as IterableIterator<Ranked>) {
      const file = row.source_file || `id:${row.id}`;
      const newFile = files.size < size && !files.has(file);
      if (newFile) files.add(file);
      if (newFile || place < size) chosen.set(row.part, { score: row.score, place });
      if (++place >= size && files.size >= size) break;
    }
  } finally {
    walk.finalize(); // a walk that stopped early would hold its read open
  }
  return chosen;
}

/**
 * The rows of the pool, best first. `params`: the FTS query, then those of `filterSql` (over `d`, oracle_documents). With
 * `perFile` the size counts twice, once for files and once for parts, so up to two times that many rows come back.
 */
export function keywordPool(sqlite: Database, filterSql: string, params: SQLQueryBindings[], size: number, perFile: boolean): Array<Record<string, any>> {
  if (!perFile) {
    return sqlite.prepare(`SELECT ${COLUMNS}, rank AS score FROM oracle_fts f JOIN oracle_documents d ON f.id = d.id
      WHERE oracle_fts MATCH ? AND ${filterSql}${openRows(sqlite)} ORDER BY rank LIMIT ?`).all(...params, size) as Array<Record<string, any>>;
  }
  return sqlite.transaction(() => { // one view of the database for the walk and the text
    const chosen = bestParts(sqlite, filterSql, params, size);
    const rows = sqlite.prepare(`SELECT f.rowid AS part, ${COLUMNS} FROM oracle_fts f JOIN oracle_documents d ON f.id = d.id
      WHERE f.rowid IN (SELECT value FROM json_each(?))`).all(JSON.stringify([...chosen.keys()])) as Array<{ part: number }>;
    return rows.map(({ part, ...row }) => ({ ...row, ...chosen.get(part)! })).sort((a, b) => a.place - b.place);
  })();
}
