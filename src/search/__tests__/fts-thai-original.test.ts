/**
 * A Thai word in a document is found by MATCH, and every read returns the document's own text.
 *
 * `porter unicode61` cannot find Thai words, so src/search/fts-write.ts segments Thai before it is
 * indexed and keeps the original in oracle_document_content. Before this, `ภาษาไทย` matched 32 of the
 * 206 chunks that contain it; after segmentation it is found, and nobody sees the inserted spaces.
 */
import { expect, test } from 'bun:test';
import { createDatabase } from '../../db/index.ts';
import { storeDocuments } from '../../indexer/storage.ts';
import { searchFts } from '../../tools/search/fts.ts';
import { sanitizeFtsQuery } from '../../tools/search/helpers.ts';
import type { ToolContext } from '../../tools/types.ts';
import type { OracleDocument } from '../../types.ts';
import { FTS_BY_ID, FTS_CONTENT_BY_ID, ftsContentIn } from '../fts-lookup.ts';

const THAI = 'ฉันชอบภาษาไทยและการเขียนโปรแกรมนักบัญชียิ้มเสมอ';
const ENGLISH = 'deploying memories into dockers';

const doc = (id: string, content: string): OracleDocument => ({
  id, type: 'learning', source_file: `ψ/memory/learnings/${id}.md`, content, concepts: [], created_at: 1, updated_at: 1,
});

async function seeded() {
  const conn = createDatabase(':memory:');
  await storeDocuments(conn.sqlite, conn.db, null, null, [doc('thai', THAI), doc('english', ENGLISH)]);
  return conn;
}

test('Thai words are found by MATCH and come back unsegmented', async () => {
  const conn = await seeded();
  try {
    const ctx = { sqlite: conn.sqlite } as unknown as ToolContext;
    for (const word of ['ภาษาไทย', 'บัญชี', 'ยิ้ม', 'โปรแกรม']) {
      const rows = searchFts(ctx, sanitizeFtsQuery(word), 'all', 10, null);
      expect(rows.map((r) => [r.id, r.content])).toEqual([['thai', THAI]]);
    }
    // The index itself holds the segmented words; the inserted spaces must not leak out.
    const indexed = conn.sqlite.query("SELECT content FROM oracle_fts WHERE oracle_fts MATCH '\"ภาษา ไทย\"'").get() as { content: string };
    expect(indexed.content).toContain('ภาษา ไทย');
  } finally { conn.storage.close(); }
});

test('id lookups return the original text, by index', async () => {
  const conn = await seeded();
  try {
    expect((conn.sqlite.query(FTS_CONTENT_BY_ID).get('thai') as { content: string }).content).toBe(THAI);
    expect(conn.sqlite.query(`SELECT f.content FROM oracle_documents d JOIN ${FTS_BY_ID} f ON f.id = d.id WHERE d.id = 'thai'`).get())
      .toEqual({ content: THAI });
    expect(conn.sqlite.query(ftsContentIn(2)).all('thai', 'english')).toContainEqual({ id: 'thai', content: THAI });
  } finally { conn.storage.close(); }
});

test('English is stored and searched exactly as before, with no original row', async () => {
  const conn = await seeded();
  try {
    const ctx = { sqlite: conn.sqlite } as unknown as ToolContext;
    expect(searchFts(ctx, sanitizeFtsQuery('deploy docker memory'), 'all', 10, null).map((r) => [r.id, r.content]))
      .toEqual([['english', ENGLISH]]);
    expect(conn.sqlite.query("SELECT id FROM oracle_document_content").all()).toEqual([{ id: 'thai' }]);
  } finally { conn.storage.close(); }
});

test('rewriting a Thai document as English drops its stale original; deleting the document drops it too', async () => {
  const conn = await seeded();
  try {
    await storeDocuments(conn.sqlite, conn.db, null, null, [doc('thai', 'now plain english')]);
    expect((conn.sqlite.query(FTS_CONTENT_BY_ID).get('thai') as { content: string }).content).toBe('now plain english');
    expect(conn.sqlite.query("SELECT id FROM oracle_document_content").all()).toEqual([]);
    await storeDocuments(conn.sqlite, conn.db, null, null, [doc('thai', THAI)]);
    conn.sqlite.run("DELETE FROM oracle_documents WHERE id = 'thai'");
    expect(conn.sqlite.query("SELECT id FROM oracle_document_content").all()).toEqual([]);
  } finally { conn.storage.close(); }
});
