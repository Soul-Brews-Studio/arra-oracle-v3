/**
 * The keyword leg of a search: the best parts of notes, or the best FILES and the best parts together (#3466).
 *
 * The list shows one row per file, so a pool of the best 200 PARTS held 46 files for a common word and hid the other files that
 * match. `perFile` puts the best part of each of the best files in the pool, and keeps the best parts beside them: the meaning
 * search can find another part of a file than its best keyword part, and the two meet in the fusion only when that part is in
 * the pool. The list keeps one row per file after the fusion (one-per-file.ts).
 * Only the best RANKED_PARTS parts are grouped, by row number and without their text, so a word in hundreds of thousands of
 * parts stays affordable; the text is read for the chosen ones only. `place` is where a part stands among ALL ranked parts
 * (0 = best). The fusion scores by place, so a part scores the same in this pool as in a pool of parts.
 */
import { FTS_COUNT_CAP } from './fts-count.ts';
import { FTS_MATCH_CONTENT } from './fts-lookup.ts';

export const RANKED_PARTS = FTS_COUNT_CAP;
const COLUMNS = `f.id, ${FTS_MATCH_CONTENT} AS content, d.type, d.source_file, d.concepts, d.project`;

/**
 * SQL with the parameters: the FTS query, those of `filterSql` (over `d`, oracle_documents), the size of the pool.
 * With `perFile` the size counts twice, once for files and once for parts, so up to two times that many rows come back.
 */
export function keywordPoolSql(filterSql: string, perFile: boolean): string {
  if (!perFile) {
    return `SELECT ${COLUMNS}, rank AS score FROM oracle_fts f JOIN oracle_documents d ON f.id = d.id
      WHERE oracle_fts MATCH ? AND ${filterSql} ORDER BY rank LIMIT ?`;
  }
  // `ranked` is ordered by rank alone: FTS5 then walks its own ranking and stops at the limit. A second sort key or a window
  // function there joins and sorts every match first (400,000 matches: 256 ms instead of 159).
  // In `files`, a bare column next to MIN() comes from the row that holds the minimum: the best part of the file.
  return `WITH ranked AS MATERIALIZED (
      SELECT f.rowid AS part, rank AS score, d.id, d.source_file FROM oracle_fts f
      JOIN oracle_fts_content c ON c.id = f.rowid JOIN oracle_documents d ON d.id = c.c0
      WHERE oracle_fts MATCH ? AND ${filterSql} ORDER BY rank LIMIT ${RANKED_PARTS}
    ), placed AS (
      SELECT *, ROW_NUMBER() OVER (ORDER BY score, part) - 1 AS place FROM ranked
    ), size AS (SELECT ? AS n), files AS (
      SELECT part, score, MIN(place) AS place FROM placed
      GROUP BY COALESCE(NULLIF(source_file, ''), 'id:' || id) ORDER BY place LIMIT (SELECT n FROM size)
    ), pool AS (
      SELECT part, score, place FROM files
      UNION SELECT part, score, place FROM placed WHERE place < (SELECT n FROM size)
    )
    SELECT ${COLUMNS}, pool.score, pool.place FROM pool JOIN oracle_fts f ON f.rowid = pool.part JOIN oracle_documents d ON d.id = f.id
    ORDER BY pool.place`;
}
