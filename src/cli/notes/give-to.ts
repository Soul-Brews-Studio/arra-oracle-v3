/** Hands a distilled note to the space of its trace (distilled.ts says which). Apart, because this writes and brings the search code with it. */
import type { Database } from 'bun:sqlite';
import { storedText } from '@/indexer/note-words.ts';
import { NOTE_TABLES } from '@/indexer/remove-documents.ts';
import { noteVectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import { removeDocumentPointers, replaceDocumentPointers } from '@/search/pointer-index.ts';
import { parseConcepts } from '@/search/query.ts';
import { hasTable } from './distilled.ts';

/** The space column of every row kept for this note, its place in the pointer lists, and its vector job. Inside the caller's transaction. */
export function giveTo(sqlite: Database, id: string, space: string): void {
  const now = Date.now();
  removeDocumentPointers(sqlite, 'default', [id]);
  noteVectorsToRemove(sqlite, [id]); // what the default space had embedded
  // A mark may not go from one space to another (the guard of migration 0032 stops the whole run), and it names a note: both
  // directions go. The backup has them; the notes themselves stay.
  sqlite.query(`UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL WHERE superseded_by IS NOT NULL
    AND ((id = ?1 AND NOT EXISTS (SELECT 1 FROM oracle_documents n WHERE n.id = oracle_documents.superseded_by AND lower(n.tenant_id) = ?2)) OR (superseded_by = ?1 AND lower(tenant_id) <> ?2))`).run(id, space);
  sqlite.query('UPDATE oracle_documents SET tenant_id = ? WHERE id = ?').run(space, id);
  for (const [table, column] of [...NOTE_TABLES, ['learn_log', 'document_id'], ['document_access', 'document_id']] as const) {
    if (!hasTable(sqlite, table)) continue;
    const columns = (sqlite.query(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((c) => c.name);
    if (columns.includes('tenant_id')) sqlite.query(`UPDATE ${table} SET tenant_id = ? WHERE ${column} = ?`).run(space, id);
  }
  sqlite.query('DELETE FROM indexing_jobs WHERE doc_id = ?').run(id); // a private space is keyword-only
  const concepts = parseConcepts((sqlite.query('SELECT concepts FROM oracle_documents WHERE id = ?').get(id) as { concepts: string | null }).concepts);
  replaceDocumentPointers(sqlite, { documentId: id, tenantId: space, content: storedText(sqlite, id) ?? '', concepts, timestamp: now });
}
