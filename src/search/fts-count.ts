/**
 * How many documents an FTS query matched, counted up to a cap (2026-12-08).
 *
 * The search total was `SELECT COUNT(*) FROM oracle_fts f JOIN oracle_documents d ON f.id = d.id WHERE MATCH ...`.
 * For "mawjs-oracle" the OR clause matched 407,911 documents, and reading f.id for every one of them loads each FTS
 * row whole (content included): 32-38 s on the one server thread, with every other request queued behind it.
 * Measured on that index: the same count capped at 10,001 rows, joined through the FTS rowid to
 * oracle_fts_content.c0 (the id, without the text), takes 182 ms; nobody pages past 10,000 results.
 *
 * The rows found are the same: oracle_fts_content is FTS5's own row store, keyed by the FTS rowid, with c0 = id
 * (see fts-lookup.ts). Above the cap the total is a floor and the caller reports it as "10,000+".
 */
import type { Database } from 'bun:sqlite';
import { openRows } from '@/indexer/closed-notes.ts';

export const FTS_COUNT_CAP = 10_000;

/** COUNT of `oracle_fts MATCH ?` rows that pass `filterSql` (over `d`, oracle_documents), stopping at cap + 1. */
export function countFtsMatches(
  sqlite: Pick<Database, 'prepare'>,
  ftsQuery: string,
  filterSql: string,
  params: unknown[],
  run: (stmt: any, args: unknown[]) => unknown = (stmt, args) => stmt.get(...args),
  joinSql = '',
): { total: number; capped: boolean } {
  const stmt = sqlite.prepare(`
    SELECT count(*) AS total FROM (
      SELECT 1 FROM oracle_fts f
      JOIN oracle_fts_content c ON c.id = f.rowid
      JOIN oracle_documents d ON d.id = c.c0
      ${joinSql}
      WHERE oracle_fts MATCH ? AND ${filterSql}${openRows(sqlite as Database)}
      LIMIT ${FTS_COUNT_CAP + 1}
    )
  `);
  const found = (run(stmt, [ftsQuery, ...params]) as { total: number } | null)?.total ?? 0;
  return { total: Math.min(found, FTS_COUNT_CAP), capped: found > FTS_COUNT_CAP };
}
