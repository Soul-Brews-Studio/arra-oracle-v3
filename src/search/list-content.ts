/**
 * Text for one page of a document list (2026-12-08).
 *
 * The grouped list (`GET /api/list`, the Feed) joined every document to its FTS text before GROUP BY source_file and
 * LIMIT: 524k rows of text read to show ten. Measured on that index: 0.46 s warm with the join, 0.15 s when the page
 * is picked from oracle_documents alone and the text is fetched for its ids only; the ids picked are the same
 * (checked at offsets 0, 100, 5,000 and 50,000, with and without a type).
 */
import type { Database } from 'bun:sqlite';
import { ftsContentIn } from './fts-lookup.ts';

/** `rows` with `content` filled in from the FTS store, in the same order; a row with no text gets ''. */
export function withFtsContent<T extends { id: string }>(sqlite: Pick<Database, 'prepare'>, rows: T[]): Array<T & { content: string }> {
  if (rows.length === 0) return [];
  const found = sqlite.prepare(ftsContentIn(rows.length)).all(...rows.map((row) => row.id)) as Array<{ id: string; content: string | null }>;
  const text = new Map(found.map((row) => [row.id, row.content ?? '']));
  return rows.map((row) => ({ ...row, content: text.get(row.id) ?? '' }));
}
