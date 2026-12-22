/**
 * Does a backup hold the same notes with the same text as the live database (#3456)? Every note is hashed by itself, so an edit
 * that keeps the length and the date of a text is seen, and the order in which rows were written does not matter.
 */
import type { Database } from 'bun:sqlite';
import { hasTable } from '@/indexer/remove-documents.ts';
import { linkedTables } from './links.ts';

// What an undo must bring back: every column but the ones a running server changes by itself (use counts, index and access
// dates), so a column added later is compared too. A full-text row gets a new rowid when the same text is written again.
const SERVER_KEEPS: Record<string, string[]> = { oracle_documents: ['usage_count', 'last_accessed_at', 'indexed_at', 'index_hash'], oracle_fts_content: ['id'] };
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** The tables that hold what a note is, with their note id column. A plugin table that goes with its note is one of them. */
const noteTables = (sqlite: Database) => [
  ['oracle_documents', 'id'], ['oracle_fts_content', 'c0'], ['oracle_document_content', 'id'], ['node_field', 'node_id'],
  ...linkedTables(sqlite).map((link) => [link.table, link.column]),
].filter(([table]) => hasTable(sqlite, table!)) as Array<[string, string]>;

/** One hash per note, of every note or of the listed ones. */
export function noteHashes(sqlite: Database, ids?: string[]): Map<string, bigint> {
  const hashes = new Map<string, bigint>();
  for (const [table, id] of noteTables(sqlite)) {
    const columns = (sqlite.query(`PRAGMA table_info(${quoted(table)})`).all() as Array<{ name: string }>)
      .map((column) => column.name).filter((name) => !SERVER_KEEPS[table]?.includes(name)).sort();
    const only = ids ? ` WHERE ${quoted(id)} IN (SELECT value FROM json_each(?))` : '';
    const statement = sqlite.prepare(`SELECT ${quoted(id)} AS "note id", ${columns.map(quoted).join(', ')} FROM ${quoted(table)}${only}`);
    try {
      for (const row of statement.iterate(...(ids ? [JSON.stringify(ids)] : [])) as Iterable<{ 'note id': string }>) {
        const note = row['note id'];
        hashes.set(note, (hashes.get(note) ?? 0n) + BigInt(Bun.hash(table + JSON.stringify(row))));
      }
    } finally { statement.finalize(); }
  }
  return hashes;
}

/** How many notes are not the same in both: changed, or in one of them only. */
export function notesThatDiffer(live: Database, copy: Map<string, bigint>): number {
  const left = new Map(copy);
  let differ = 0;
  for (const [note, hash] of noteHashes(live)) {
    if (left.get(note) !== hash) differ++;
    left.delete(note);
  }
  return differ + left.size;
}

/** A running server adds log rows all the time, so the live log is compared up to the backup's last row. */
export function sameLog(live: Database, copy: Database, { table, column }: { table: 'learn_log' | 'search_log'; column: string }): boolean {
  if (!hasTable(live, table)) return true;
  if (!hasTable(copy, table)) return false;
  const { last } = copy.query(`SELECT COALESCE(MAX(id), 0) AS last FROM ${table}`).get() as { last: number };
  const upTo = (sqlite: Database) => {
    let hash: number | bigint = 0;
    const statement = sqlite.prepare(`SELECT id, ${column} AS kept FROM ${table} WHERE id <= ? ORDER BY id`);
    try { for (const row of statement.iterate(last)) hash = Bun.hash(JSON.stringify(row), BigInt(hash)); } finally { statement.finalize(); }
    return BigInt(hash);
  };
  return upTo(live) === upTo(copy);
}
