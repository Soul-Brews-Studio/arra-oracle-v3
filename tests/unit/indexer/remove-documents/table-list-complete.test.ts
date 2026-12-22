// #3456: a new table that keeps a row per note must join NOTE_TABLES, or be named here with the reason it stays.
import { expect, test } from 'bun:test';
import { NOTE_TABLES } from '@/indexer/remove-documents.ts';
import { open } from './_kit.ts';

const STAYS = new Set([
  'learn_log.document_id',            // a log of what was learned, and when
  'document_access.document_id',      // a log of reads
  'private_vector_todo.doc_id',       // tells the next run with the space's token which vectors to delete (#3436)
  'vector_index_manifest.chunk_id',   // tells the next vector run which vectors to delete
]);
const HANDLED = ['oracle_documents.id', 'oracle_fts.id', 'oracle_pointer_index.doc_ids'];

test('every column that holds a note id is removed with the note or named as staying', () => {
  const { sqlite, storage } = open();
  const known = new Set([...NOTE_TABLES.map(([table, column]) => `${table}.${column}`), ...STAYS, ...HANDLED]);
  const tables = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as Array<{ name: string }>;
  const found: string[] = [];
  for (const { name } of tables) {
    const linked = (sqlite.query(`PRAGMA foreign_key_list('${name}')`).all() as Array<{ table: string; from: string }>).filter((fk) => fk.table === 'oracle_documents').map((fk) => fk.from);
    const named = (sqlite.query(`PRAGMA table_info('${name}')`).all() as Array<{ name: string }>).map((c) => c.name).filter((c) => /^(doc|document|node|chunk)_ids?$/.test(c));
    for (const column of new Set([...linked, ...named])) found.push(`${name}.${column}`);
  }
  expect(found.length).toBeGreaterThan(6);
  expect(found.filter((column) => !known.has(column))).toEqual([]);
  storage.close();
});
