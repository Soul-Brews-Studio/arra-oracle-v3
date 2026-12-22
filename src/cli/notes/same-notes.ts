/**
 * Does a backup hold the same notes with the same text as the live database (#3456)? Every note is hashed by itself, so an edit
 * that keeps the length and the date of a text is seen, and the order in which rows were written does not matter.
 */
import type { Database } from 'bun:sqlite';
import { hasTable } from '@/indexer/remove-documents.ts';

// What an undo must bring back. Not the columns a running server changes by itself: use counts, index and access dates.
const NOTE_TEXT = [
  ['oracle_documents', 'id', 'tenant_id, type, source_file, concepts, created_at, updated_at, superseded_by'],
  ['oracle_fts_content', 'c0', 'c1, c2'],
  ['oracle_document_content', 'id', 'content'],
] as const;

function noteHashes(sqlite: Database): Map<string, bigint> {
  const hashes = new Map<string, bigint>();
  for (const [table, id, columns] of NOTE_TEXT) {
    if (!hasTable(sqlite, table)) continue;
    const statement = sqlite.prepare(`SELECT ${id} AS note, ${columns} FROM ${table}`);
    try {
      for (const row of statement.iterate() as Iterable<{ note: string }>) {
        hashes.set(row.note, (hashes.get(row.note) ?? 0n) + BigInt(Bun.hash(table + JSON.stringify(row))));
      }
    } finally { statement.finalize(); }
  }
  return hashes;
}

/** How many notes are not the same in both: changed, or in one of them only. */
export function notesThatDiffer(live: Database, copy: Database): number {
  const left = noteHashes(copy);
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
