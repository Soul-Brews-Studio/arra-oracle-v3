// #3456: the log still says that a note was learned, and when, but keeps no words of a removed one.
import { expect, test } from 'bun:test';
import { removeDocuments, removeNoteRows } from '@/indexer/remove-documents.ts';
import { open, seedNote } from './_kit.ts';

for (const [name, remove] of [
  ['removed', (conn: ReturnType<typeof open>) => removeDocuments(conn, ['gone'])],
  ['soft-deleted', (conn: ReturnType<typeof open>) => removeNoteRows(conn.sqlite, ['gone'])],
] as const) {
  test(`a ${name} note leaves its learn_log row without the preview; another note keeps its own`, () => {
    const conn = open();
    for (const id of ['gone', 'kept']) {
      seedNote(conn.sqlite, id);
      conn.sqlite.query("INSERT INTO learn_log (document_id, pattern_preview, source, created_at) VALUES (?, ?, 'test', 7)").run(id, `text of ${id}`);
    }
    remove(conn);
    expect(conn.sqlite.query('SELECT document_id AS id, pattern_preview AS preview, created_at AS at FROM learn_log ORDER BY id').all()).toEqual([
      { id: 'gone', preview: null, at: 7 }, { id: 'kept', preview: 'text of kept', at: 7 },
    ]);
    conn.storage.close();
  });
}
