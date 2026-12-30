/**
 * Which of this run's chunks differ from what the database already holds.
 *
 * Storage writes `enrichTextWithAcronyms(doc.content)` (src/indexer/write-doc.ts), so that is what the stored
 * text is compared with. Comparing the raw text called every document that mentions API or DB changed on
 * every run, and a changed document gets a fresh vector job per model.
 *
 * The stored text is looked up by id, one slice at a time, from the FTS content table's id index (any
 * created_by, superseded rows included: storage overwrites whatever row has the id). Nothing keeps the corpus
 * text: the result is only the ids that differ.
 */
import type { Database } from 'bun:sqlite';
import { enrichTextWithAcronyms } from '../search/acronyms.ts';
import { ftsContentIn } from '../search/fts-lookup.ts';
import type { OracleDocument } from '../types.ts';
import { yieldToEventLoop } from './storage.ts';

export const CHANGED_SLICE = 500;

export async function changedDocumentIds(sqlite: Database, documents: OracleDocument[]): Promise<Set<string>> {
  const changed = new Set<string>();
  for (let i = 0; i < documents.length; i += CHANGED_SLICE) {
    const slice = documents.slice(i, i + CHANGED_SLICE);
    const stored = storedTextById(sqlite, slice.map((doc) => doc.id));
    for (const doc of slice) {
      const prior = stored.get(doc.id);
      if (prior === undefined || prior !== enrichTextWithAcronyms(doc.content)) changed.add(doc.id);
    }
    await yieldToEventLoop();
  }
  return changed;
}

/** Stored text per id (more than one FTS row for an id joins them with a newline, so it never equals one document). */
function storedTextById(sqlite: Database, ids: string[]): Map<string, string> {
  const stored = new Map<string, string>();
  if (ids.length === 0) return stored;
  const rows = sqlite.query(ftsContentIn(ids.length)).all(...ids) as Array<{ id: string; content: string | null }>;
  for (const row of rows) {
    const text = row.content ?? '';
    const before = stored.get(row.id);
    stored.set(row.id, before === undefined ? text : `${before}\n${text}`);
  }
  return stored;
}
