/**
 * The pointer lists a long removal empties before its first batch (#3456), and what it took from them: a note that is still
 * there at the end (edited or moved during the run) gets its entries back.
 */
import type { Database } from 'bun:sqlite';
import { takeFromPointerRows } from '@/indexer/remove-documents.ts';
import { parseIds } from '@/search/pointer-ranking.ts';

interface Row { id: string; tenant_id: string; kind: string; key: string; doc_ids: string }
export type Taken = Map<string, Omit<Row, 'doc_ids' | 'id'> & { ids: string[] }>;

const rowsOf = (sqlite: Database, listIds: string[]) =>
  sqlite.query('SELECT id, tenant_id, kind, key, doc_ids FROM oracle_pointer_index WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(listIds)) as Row[];

/** Call it in a write transaction: the lists are read again there, since a server may have added a note to one of them. */
export function takeOut(sqlite: Database, listIds: string[], gone: ReadonlySet<string>, taken: Taken): void {
  const rows = rowsOf(sqlite, listIds);
  for (const { id, tenant_id, kind, key, doc_ids } of rows) {
    const ids = parseIds(doc_ids).filter((note) => gone.has(note));
    if (ids.length > 0) taken.set(id, { tenant_id, kind, key, ids });
  }
  takeFromPointerRows(sqlite, rows, gone);
}

export function putBack(sqlite: Database, taken: Taken): void {
  const all = JSON.stringify([...new Set([...taken.values()].flatMap((list) => list.ids))]);
  const there = new Set((sqlite.query('SELECT id FROM oracle_documents WHERE id IN (SELECT value FROM json_each(?))').all(all) as Array<{ id: string }>).map((row) => row.id));
  if (there.size === 0) return;
  for (const [id, list] of taken) {
    const back = list.ids.filter((note) => there.has(note));
    if (back.length === 0) continue;
    const now = rowsOf(sqlite, [id])[0];
    const ids = JSON.stringify([...new Set([...(now ? parseIds(now.doc_ids) : []), ...back])].sort());
    if (now) sqlite.query('UPDATE oracle_pointer_index SET doc_ids = ?, updated_at = ? WHERE id = ?').run(ids, Date.now(), id);
    else sqlite.query('INSERT INTO oracle_pointer_index (id, tenant_id, kind, key, doc_ids, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, list.tenant_id, list.kind, list.key, ids, Date.now());
  }
}
