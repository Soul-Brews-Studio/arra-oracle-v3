// #3456: a removed note takes its row in every table with it, whether or not the connection has foreign_keys on.
import { expect, test } from 'bun:test';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { EVERY_TABLE, open, pointer, seedNote, tablesHolding } from './_kit.ts';

for (const foreignKeys of [true, false]) {
  test(`foreign_keys ${foreignKeys ? 'on' : 'off'}: removed notes leave no row, the others keep theirs`, () => {
    const conn = open(undefined, foreignKeys);
    const { sqlite } = conn;
    for (const id of ['a', 'b', 'c']) seedNote(sqlite, id);
    for (const id of ['x', 'y']) seedNote(sqlite, id, 'cedar');
    expect(tablesHolding(sqlite, 'a')).toEqual(EVERY_TABLE);

    removeDocuments(conn, ['a', 'b', 'x']);

    for (const id of ['a', 'b', 'x']) expect(tablesHolding(sqlite, id)).toEqual([]);
    for (const id of ['c', 'y']) expect(tablesHolding(sqlite, id)).toEqual(EVERY_TABLE);
    expect(pointer(sqlite, 'default', 'shared')).toEqual(['c']);
    expect(pointer(sqlite, 'cedar', 'shared')).toEqual(['y']);
    expect(pointer(sqlite, 'default', 'own-a')).toBeNull();
    conn.storage.close();
  });
}

test('a superseded note is not a removed note: its rows stay', () => {
  const conn = open();
  seedNote(conn.sqlite, 'old');
  seedNote(conn.sqlite, 'new');
  seedNote(conn.sqlite, 'gone');
  conn.sqlite.query("UPDATE oracle_documents SET superseded_by = 'new', superseded_at = 1 WHERE id = 'old'").run();
  removeDocuments(conn, ['gone']);
  expect(tablesHolding(conn.sqlite, 'old')).toEqual(EVERY_TABLE);
  conn.storage.close();
});

test('emptying a whole space, more notes than one page of pointers and one list of SQL variables hold', () => {
  const conn = open(undefined, false);
  const { sqlite } = conn;
  const ids = Array.from({ length: 2500 }, (_, i) => `n${String(i).padStart(5, '0')}`);
  sqlite.transaction(() => { for (const id of ids) seedNote(sqlite, id, 'cedar'); seedNote(sqlite, 'kept'); })();
  removeDocuments(conn, [...ids, ...Array.from({ length: 40_000 }, (_, i) => `never-${i}`)]);
  for (const table of ['oracle_documents', 'oracle_entity_links', 'oracle_text_fingerprint', 'oracle_fts', 'node_field']) {
    expect({ table, ...(sqlite.query(`SELECT COUNT(*) AS n FROM ${table}`).get() as object) }).toEqual({ table, n: 1 });
  }
  expect(sqlite.query("SELECT COUNT(*) AS n FROM oracle_pointer_index WHERE tenant_id = 'cedar'").get()).toEqual({ n: 0 });
  expect(tablesHolding(sqlite, 'kept')).toEqual(EVERY_TABLE);
  conn.storage.close();
}, 30_000);
