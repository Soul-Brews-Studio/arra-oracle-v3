/**
 * What a `notes` command would touch (#3456): row counts per table and per space. Never a title, a text, an entity or a note id.
 * A picker says which note ids count: the ids of a list, or every id with no row in oracle_documents.
 */
import type { Database } from 'bun:sqlite';
import { hasTable, NOTE_TABLES, type PointerRow } from '@/indexer/remove-documents.ts';
import { parseIds } from '@/search/pointer-ranking.ts';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { goesWithNote, linkedTables } from './links.ts';

export type Log = (line: string) => void;
export interface TableCount { table: string; space: string; rows: number }
/** `sql(column)` is a WHERE condition on a note id column; `params` are its bound values; `among` is the same test for a list of ids. */
export interface Picker { sql(column: string): string; params: string[]; among(sqlite: Database, ids: string[]): Set<string>; gone?: true }
/** A note indexed in sections or chunks is stored as `<id>_<n>` or `<id>__chunk_<n>`: a log row under `<id>` is not left over. */
export const NO_PARTS = " AND NOT EXISTS (SELECT 1 FROM oracle_documents part WHERE part.id > learn_log.document_id || '_' AND part.id < learn_log.document_id || '`')";

/** Shown for a table that does not record the space of its rows. */
export const NO_SPACE = '(not recorded)';
export const POINTER_PAGE = 500;

export function goneNotes(): Picker {
  return {
    sql: (column) => `NOT EXISTS (SELECT 1 FROM oracle_documents live WHERE live.id = ${column})`,
    params: [],
    gone: true,
    among(sqlite, ids) {
      const rows = sqlite.query('SELECT value AS id FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM oracle_documents live WHERE live.id = value)').all(JSON.stringify(ids));
      return new Set((rows as Array<{ id: string }>).map((row) => row.id));
    },
  };
}

export function theseNotes(ids: string[]): Picker {
  const wanted = new Set(ids);
  return {
    sql: (column) => `${column} IN (SELECT value FROM json_each(?))`,
    params: [JSON.stringify(ids)],
    among: (_sqlite, some) => new Set(some.filter((id) => wanted.has(id))),
  };
}

export function* pointerPages(sqlite: Database): Generator<Array<PointerRow & { tenant_id: string }>> {
  if (!hasTable(sqlite, 'oracle_pointer_index')) return;
  const page = sqlite.query('SELECT id, tenant_id, doc_ids FROM oracle_pointer_index WHERE id > ? ORDER BY id LIMIT ?');
  for (let after = ''; ;) {
    const rows = page.all(after, POINTER_PAGE) as Array<PointerRow & { tenant_id: string }>;
    if (rows.length > 0) yield rows;
    if (rows.length < POINTER_PAGE) return;
    after = rows[rows.length - 1]!.id;
  }
}

const hasSpace = (sqlite: Database, table: string) =>
  (sqlite.query(`PRAGMA table_info("${table.replaceAll('"', '""')}")`).all() as Array<{ name: string }>).some((column) => column.name === 'tenant_id');

/**
 * Every table a removal touches, with the rows it would touch there. A table with nothing to do is left out. `removing` is for
 * a command that deletes the note rows: then the tables SQLite changes with them, and the copies that go live, count too.
 */
export function countRows(sqlite: Database, pick: Picker, removing = false): TableCount[] {
  const out: TableCount[] = [];
  const add = (table: string, column: string, shown = table, extra = '') => {
    if (!hasTable(sqlite, table)) return;
    const space = hasSpace(sqlite, table) ? 'tenant_id' : `'${NO_SPACE}'`;
    const name = `"${table.replaceAll('"', '""')}"`;
    out.push(...sqlite.query(`SELECT '${shown.replaceAll("'", "''")}' AS "table", ${space} AS space, COUNT(*) AS rows FROM ${name} AS ${table === 'learn_log' ? 'learn_log' : 'counted'} WHERE ${pick.sql(`${table === 'learn_log' ? 'learn_log' : 'counted'}."${column.replaceAll('"', '""')}"`)}${extra} GROUP BY 2 ORDER BY 2`)
      .all(...pick.params) as TableCount[]);
  };
  add('oracle_documents', 'id');
  for (const [table, column] of NOTE_TABLES) add(table, column);
  add('oracle_fts_content', 'c0', 'oracle_fts');
  add('learn_log', 'document_id', 'learn_log (preview cleared, row stays)', ` AND pattern_preview IS NOT NULL${pick.gone ? NO_PARTS : ''}`);
  if (removing) {
    for (const link of linkedTables(sqlite)) add(link.table, link.column, `${link.table} (linked table, ${goesWithNote(link) ? 'goes with the note' : 'link cleared, row stays'})`);
    out.push(...sqlite.query(`SELECT 'oracle_documents (copies that go live again, row stays)' AS "table", tenant_id AS space, COUNT(*) AS rows FROM oracle_documents AS copy
      WHERE superseded_reason = ? AND ${pick.sql('copy.superseded_by')} AND NOT (${pick.sql('copy.id')}) GROUP BY 2 ORDER BY 2`).all(DUP_REASON, ...pick.params, ...pick.params) as TableCount[]);
  }
  const lists = new Map<string, number>();
  for (const rows of pointerPages(sqlite)) {
    const parsed = rows.map((row) => ({ space: row.tenant_id, ids: parseIds(row.doc_ids) }));
    const picked = pick.among(sqlite, [...new Set(parsed.flatMap((row) => row.ids))]);
    if (picked.size === 0) continue;
    for (const row of parsed) if (row.ids.some((id) => picked.has(id))) lists.set(row.space, (lists.get(row.space) ?? 0) + 1);
  }
  for (const [space, rows] of [...lists].sort(([a], [b]) => a.localeCompare(b))) out.push({ table: 'oracle_pointer_index (lists)', space, rows });
  return out;
}

export const total = (counts: TableCount[]) => counts.reduce((sum, count) => sum + count.rows, 0);

export function printCounts(title: string, counts: TableCount[], log: Log): void {
  log(title);
  if (counts.length === 0) { log('  nothing'); return; }
  const width = Math.max(...counts.map((count) => count.table.length));
  for (const count of counts) log(`  ${count.table.padEnd(width)}  space ${count.space}  ${count.rows}`);
}
