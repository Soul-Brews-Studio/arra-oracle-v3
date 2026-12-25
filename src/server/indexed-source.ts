import type { Database } from 'bun:sqlite';

/** `created_by` of a document the owner of the server created over POST /api/doc with a `source_file` of his choice. */
export const NAMED_BY_OWNER = 'import-obsidian:owner';
/** `created_by` of any other document created over POST /api/doc. */
export const NAMED_BY_CALLER = 'import-obsidian';

/**
 * Rule 6 of readable-path.ts for a path outside a ψ folder: does a row make this path a document? Only a row the indexer or the owner wrote.
 *   - The owner's: NAMED_BY_OWNER.
 *   - The indexer's: it carries the indexer's fingerprint (`index_hash`), or `created_by` is the indexer's name, or it has none (rows from
 *     before that column was filled; no route writes such a row).
 *   - A `learning` does not count: the indexer reads learnings from ψ folders only, and PUT /api/learn/:id can change where one points.
 * Every other row (a note somebody learned, a document somebody posted) does not count. Notes in a ψ folder never get here.
 */
export function countsAsIndexed(sqlite: Database, sourceFile: string): boolean {
  try {
    return !!sqlite.prepare(`SELECT 1 FROM oracle_documents WHERE source_file = ?1 AND (created_by = ?2 OR (type <> 'learning'
      AND (index_hash IS NOT NULL OR created_by IS NULL OR created_by IN ('indexer', 'retro_indexer')))) LIMIT 1`).get(sourceFile, NAMED_BY_OWNER);
  } catch { return false; }
}
