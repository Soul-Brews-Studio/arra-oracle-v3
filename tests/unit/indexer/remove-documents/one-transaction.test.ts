// #3456: the note and its rows go together or not at all.
import { expect, test } from 'bun:test';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { EVERY_TABLE, open, pointer, seedNote, tablesHolding } from './_kit.ts';

test('when the note row cannot be deleted, every other row is still there', () => {
  const conn = open();
  seedNote(conn.sqlite, 'a');
  conn.sqlite.run("CREATE TRIGGER refuse BEFORE DELETE ON oracle_documents BEGIN SELECT RAISE(ABORT, 'not now'); END");
  expect(() => removeDocuments(conn, ['a'])).toThrow();
  expect(tablesHolding(conn.sqlite, 'a')).toEqual(EVERY_TABLE);
  expect(pointer(conn.sqlite, 'default', 'own-a')).toEqual(['a']);
  conn.storage.close();
});

test('a list that cannot be read is left alone', () => {
  const conn = open();
  seedNote(conn.sqlite, 'a');
  conn.sqlite.run("INSERT INTO oracle_pointer_index (id, tenant_id, kind, key, doc_ids, updated_at) VALUES ('odd', 'default', 'topic', 'odd', 'not json', 1)");
  removeDocuments(conn, ['a']);
  expect(conn.sqlite.query("SELECT doc_ids FROM oracle_pointer_index WHERE id = 'odd'").get()).toEqual({ doc_ids: 'not json' });
  conn.storage.close();
});
