/**
 * Tables that refer to a note by a foreign key and that removeDocuments does not clear itself, such as a plugin's (#3456). With
 * foreign_keys on, SQLite deletes or clears their rows with the note: they are counted, hashed and named like the others.
 */
import type { Database } from 'bun:sqlite';
import { NOTE_TABLES } from '@/indexer/remove-documents.ts';

export interface Link { table: string; column: string; to: string | null; onDelete: string }
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
const CLEARS = new Set(['SET NULL', 'SET DEFAULT']);
export const goesWithNote = (link: Link) => link.onDelete === 'CASCADE';

const refersTo = (sqlite: Database, target: string) =>
  (sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).flatMap(({ name }) =>
    (sqlite.query('SELECT "table" AS t, "from" AS f, "to" AS k, on_delete AS d FROM pragma_foreign_key_list(?)').all(name) as Array<{ t: string; f: string; k: string | null; d: string }>)
      .filter((key) => key.t.toLowerCase() === target.toLowerCase())
      .map((key): Link => ({ table: name, column: key.f, to: key.k, onDelete: key.d })));

export function linkedTables(sqlite: Database): Link[] {
  const own = new Set(NOTE_TABLES.map(([table]) => table));
  return refersTo(sqlite, 'oracle_documents').filter((link) => !own.has(link.table));
}

/** Why these notes cannot be removed with every touched row counted, or null. */
export function linkRefusal(sqlite: Database, ids: string[]): string | null {
  for (const link of linkedTables(sqlite)) {
    if (link.to && link.to !== 'id') return `the table ${link.table} refers to notes by another column than the id: what a removal would do there cannot be counted`;
    if (goesWithNote(link)) {
      if (refersTo(sqlite, link.table).length > 0) return `rows of ${link.table} go with a note, and another table refers to them: what would go there cannot be counted`;
    } else if (!CLEARS.has(link.onDelete) && sqlite.query(`SELECT 1 FROM ${quoted(link.table)} WHERE ${quoted(link.column)} IN (SELECT value FROM json_each(?)) LIMIT 1`).get(JSON.stringify(ids))) {
      return `the table ${link.table} refers to these notes and does not let them be deleted: clear those rows first`;
    }
  }
  return null;
}
