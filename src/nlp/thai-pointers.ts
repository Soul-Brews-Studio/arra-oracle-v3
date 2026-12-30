// Pointer-index rows for Thai NER entities, changed by primary key only. replaceDocumentPointers would also do it,
// but its removeDocumentPointers reads every pointer row of the tenant (97k rows, 758 MB of JSON on the test hub)
// on every call: run per document by the NER sweep it held /api/health for 90 s. Here a document's old Thai
// entities (from its cache row) lose the id and its new ones gain it, a handful of rows each.
import type { Database } from 'bun:sqlite';
import { entityKey } from '../search/entity-key.ts';
import { keepsSideLists } from '../search/side-lists.ts';

const rowId = (tenant: string, key: string) => `${tenant}:entity:${key}`;

export function moveThaiEntityPointers(sqlite: Database, input: { documentId: string; tenantId: string; before: string[]; after: string[] }): void {
  if (!keepsSideLists()) return;
  const keys = (xs: string[]) => new Set(xs.map(entityKey).filter(Boolean));
  const before = keys(input.before), after = keys(input.after), now = Date.now();
  const get = sqlite.query<{ ids: string }, [string]>('SELECT doc_ids AS ids FROM oracle_pointer_index WHERE id = ?');
  try {
    for (const key of before) {
      if (after.has(key)) continue;
      const row = get.get(rowId(input.tenantId, key));
      if (!row) continue;
      const ids = (JSON.parse(row.ids) as string[]).filter((id) => id !== input.documentId);
      if (ids.length) sqlite.query('UPDATE oracle_pointer_index SET doc_ids = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(ids), now, rowId(input.tenantId, key));
      else sqlite.query('DELETE FROM oracle_pointer_index WHERE id = ?').run(rowId(input.tenantId, key));
    }
    for (const key of after) {
      const row = get.get(rowId(input.tenantId, key));
      const ids = new Set(row ? (JSON.parse(row.ids) as string[]) : []);
      if (ids.has(input.documentId)) continue;
      ids.add(input.documentId);
      sqlite.query(`INSERT INTO oracle_pointer_index (id, tenant_id, kind, key, doc_ids, updated_at) VALUES (?, ?, 'entity', ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET doc_ids = excluded.doc_ids, updated_at = excluded.updated_at`)
        .run(rowId(input.tenantId, key), input.tenantId, key, JSON.stringify([...ids].sort()), now);
    }
  } catch (error) {
    if (!String(error).includes('no such table')) throw error;
  }
}

/** Every Thai entity in a document's cache row (not filtered by its text: these are what the pointers hold). */
export function storedThaiEntities(sqlite: Database, documentId: string): string[] {
  try {
    const row = sqlite.query<{ e: string }, [string]>('SELECT entities AS e FROM oracle_thai_entities WHERE document_id = ?').get(documentId);
    return row ? (JSON.parse(row.e) as Array<{ text: string }>).map((x) => x.text) : [];
  } catch { return []; }
}
