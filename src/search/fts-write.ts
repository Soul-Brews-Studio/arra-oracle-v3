/**
 * The one place text becomes oracle_fts content.
 *
 * `porter unicode61` cannot find Thai words (it splits at vowel and tone marks and has no idea where
 * a word ends), so Thai runs are word-segmented before they are indexed. The document's own text is
 * then no longer in oracle_fts, so whenever segmentation changed it the original is kept in
 * oracle_document_content; src/search/fts-lookup.ts reads COALESCE(original, FTS text).
 * Rows without Thai get no original row and are stored exactly as before.
 */
import type { Database } from 'bun:sqlite';
import { sql } from 'drizzle-orm';
import { FTS_ORIGINAL_TABLE_SQL } from './fts-lookup.ts';
import { segmentThaiText } from './fts-text.ts';
import { vectorsDue } from '@/vector/private-todo.ts';

/** A bun:sqlite connection, or a Drizzle db/transaction on one. */
export type FtsWriter = Database | { run(query: ReturnType<typeof sql>): unknown };

const UPSERT = 'INSERT INTO oracle_document_content (id, content) VALUES (?, ?) '
  + 'ON CONFLICT(id) DO UPDATE SET content = excluded.content';
const CLEAR = 'DELETE FROM oracle_document_content WHERE id = ?';

/** Not `instanceof`: src/db/index.ts hands out a proxy for the bun:sqlite connection. */
function isBunSqlite(db: FtsWriter): db is Database {
  return typeof (db as Database).prepare === 'function' && !('select' in db);
}

function keepOriginal(db: FtsWriter, id: string, content: string): void {
  if (isBunSqlite(db)) { db.run(FTS_ORIGINAL_TABLE_SQL); db.run(UPSERT, [id, content]); return; }
  db.run(sql.raw(FTS_ORIGINAL_TABLE_SQL));
  db.run(sql`INSERT INTO oracle_document_content (id, content) VALUES (${id}, ${content})
    ON CONFLICT(id) DO UPDATE SET content = excluded.content`);
}

function clearOriginal(db: FtsWriter, id: string): void {
  if (isBunSqlite(db)) db.run(CLEAR, [id]);
  else db.run(sql`DELETE FROM oracle_document_content WHERE id = ${id}`);
}

function isMissingTable(error: unknown): boolean {
  for (let e = error; e instanceof Error; e = e.cause) {
    if (/no such table: oracle_document_content/.test(e.message)) return true; // Drizzle wraps it in .cause
  }
  return false;
}

/**
 * Text to store in oracle_fts.content for `id`, recording or clearing its original.
 * Run it in the same transaction as the FTS insert; the caller still owns deleting the old FTS row.
 */
export function ftsContent(db: FtsWriter, id: string, content: string): string {
  vectorsDue(db, [id]); // every write of a note's text passes here; nothing for a space without a store of its own (#3436)
  const searchText = segmentThaiText(content);
  if (searchText !== content) {
    keepOriginal(db, id, content);
    return searchText;
  }
  try {
    clearOriginal(db, id); // it may have been Thai before
  } catch (error) {
    if (!isMissingTable(error)) throw error; // hand-built schema that never held Thai
  }
  return content;
}
