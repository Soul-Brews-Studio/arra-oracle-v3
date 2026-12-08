/** Raw bun:sqlite writers (learn, session summaries, doc edits, vault sync) segment Thai the same way. */
import { expect, test } from 'bun:test';
import { createDatabase } from '@/db/index.ts';
import { FTS_DELETE_BY_ID, FTS_MATCH_CONTENT } from '@/search/fts-lookup.ts';
import { ftsContent } from '@/search/fts-write.ts';
import { buildTenantFtsQuery } from '@/search/query.ts';

const THAI = 'บันทึกการประชุมเรื่องภาษาไทย';

test('a Thai row written through a bun:sqlite connection is found and read back unsegmented', () => {
  const conn = createDatabase(':memory:');
  try {
    const put = (content: string) => {
      conn.sqlite.prepare(FTS_DELETE_BY_ID).run('t1');
      conn.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)')
        .run('t1', ftsContent(conn.sqlite, 't1', content), '');
    };
    put(THAI);
    const match = `SELECT f.id, ${FTS_MATCH_CONTENT} AS content FROM oracle_fts f WHERE oracle_fts MATCH ?`;
    expect(conn.sqlite.query(match).all(buildTenantFtsQuery('ภาษาไทย'))).toEqual([{ id: 't1', content: THAI }]);
    put('english only');
    expect(conn.sqlite.query(match).all('"english"')).toEqual([{ id: 't1', content: 'english only' }]);
    expect(conn.sqlite.query('SELECT count(*) AS n FROM oracle_document_content').get()).toEqual({ n: 0 });
  } finally { conn.storage.close(); }
});
