/**
 * Look oracle_fts rows up by document id without scanning the whole FTS table.
 *
 * oracle_fts is `fts5(id UNINDEXED, content, concepts)`. UNINDEXED means FTS5 cannot use `id` to find a
 * row: `WHERE id = ?` and every `JOIN oracle_fts f ON f.id = d.id` walk every row and read its text. On
 * the 328k-row test hub that froze the server for minutes (the Graph tab, health 2.3 s, entity coverage
 * 1.8 s) and it is the root cause of issues #3098 #3025 #3062 #3039 #2930 #3114 and PR #3069.
 *
 * FTS5 keeps the row data in an ordinary shadow table, `oracle_fts_content(id INTEGER PRIMARY KEY, c0, c1, c2)`,
 * where c0/c1/c2 are id/content/concepts and its `id` is the FTS rowid. An index on c0 (made at open, below)
 * turns every lookup into an index search: 11.5 ms -> 0.05 ms on 200k rows.
 * The shadow table exists wherever oracle_fts does, so these queries work on any database; without the
 * index they are only as slow as before.
 *
 * SQLite 3.55.0 and later refuse to MAKE that index in a connection in defensive mode, and bun opens every connection so
 * ("table oracle_fts_content may not be indexed"). An index that is there already goes on working, and is kept up to date. So a
 * database made under 3.55 has none: 12 ms for a lookup and 39 ms for a delete on 118k rows, where the index takes 0.01 and 0.07.
 *
 * Use FTS_BY_ID in place of `oracle_fts` whenever the DOCUMENT side drives the query (a join on id, a
 * lookup by id). Keep `oracle_fts` itself for `MATCH` queries, which FTS drives.
 *
 * Thai text is word-segmented before it is written to oracle_fts (src/search/fts-write.ts), so FTS holds
 * `ภาษา ไทย` where the document says `ภาษาไทย`. The unsegmented original is kept in
 * oracle_document_content (migration 0043) for exactly those rows; every lookup here returns
 * COALESCE(original, FTS text), by primary key, so readers see the document's own bytes.
 */
import type { Database } from 'bun:sqlite';

/** Drop-in for `oracle_fts` in a JOIN or FROM: same column names (id, content, concepts) plus rowid_. */
/** Original text of an oracle_fts_content row (c0 = id, c1 = FTS text), by primary key. */
export const FTS_ORIGINAL_C1 = 'COALESCE((SELECT o.content FROM oracle_document_content o WHERE o.id = c0), c1)';

export const FTS_BY_ID = `(SELECT id AS rowid_, c0 AS id, ${FTS_ORIGINAL_C1} AS content, c2 AS concepts FROM oracle_fts_content)`;

/** Text of one document: `SELECT content FROM oracle_fts WHERE id = ?`, by index. */
export const FTS_CONTENT_BY_ID = `SELECT ${FTS_ORIGINAL_C1} AS content, c2 AS concepts FROM oracle_fts_content WHERE c0 = ?`;

/** id + text for `count` ids in one indexed pass: bind the ids in order. */
export function ftsContentIn(count: number): string {
  return `SELECT c0 AS id, ${FTS_ORIGINAL_C1} AS content FROM oracle_fts_content WHERE c0 IN (${Array(count).fill('?').join(',')})`;
}

/** FTS rowid (`part`) + id for `count` ids in one indexed pass, without their text: bind the ids in order. */
export function ftsPartsIn(count: number): string {
  return `SELECT id AS part, c0 AS id FROM oracle_fts_content WHERE c0 IN (${Array(count).fill('?').join(',')})`;
}

/** Original text for a MATCH query over `oracle_fts f`: use in place of `f.content`. */
export const FTS_MATCH_CONTENT = 'COALESCE((SELECT o.content FROM oracle_document_content o WHERE o.id = f.id), f.content)';

export const FTS_ORIGINAL_TABLE_SQL = 'CREATE TABLE IF NOT EXISTS oracle_document_content '
  + '(id TEXT PRIMARY KEY NOT NULL, content TEXT NOT NULL)';

/** Remove a document's FTS row(s): `DELETE FROM oracle_fts WHERE id = ?`, by rowid (FTS stays consistent). */
export const FTS_DELETE_BY_ID = 'DELETE FROM oracle_fts WHERE rowid IN (SELECT id FROM oracle_fts_content WHERE c0 = ?)';

export const FTS_ID_INDEX_SQL = 'CREATE INDEX IF NOT EXISTS idx_oracle_fts_content_c0 ON oracle_fts_content(c0)';

/**
 * Make the originals table, and the c0 index where SQLite allows it, if oracle_fts exists. Safe to call on every open; a no-op when both are there.
 * False: there is no index, so lookups work and are only slower.
 */
export function ensureFtsIdIndex(sqlite: Database): boolean {
  const has = (name: string) => !!sqlite.query('SELECT 1 FROM sqlite_master WHERE name = ?').get(name);
  try {
    if (!has('oracle_fts_content')) return false;
    sqlite.run(FTS_ORIGINAL_TABLE_SQL); // every lookup above reads it, with or without the index
    if (!has('idx_oracle_fts_content_c0')) sqlite.run(FTS_ID_INDEX_SQL); // asked first: 3.55 refuses the statement even when the index is there
    return true;
  } catch {
    return false; // SQLite 3.55 and later, a read-only open, or an unusual FTS layout
  }
}
