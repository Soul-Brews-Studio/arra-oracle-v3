/** Lookups by document id use the c0 index, give the same answers, and keep FTS consistent. */
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { ensureFtsIdIndex, FTS_BY_ID, FTS_CONTENT_BY_ID, FTS_DELETE_BY_ID, FTS_ORIGINAL_TABLE_SQL } from '@/search/fts-lookup.ts';

function db() {
  const d = new Database(':memory:');
  d.run("CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts, tokenize='porter unicode61')");
  d.run('CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, concepts TEXT, indexed_at INTEGER)');
  d.run(FTS_ORIGINAL_TABLE_SQL);
  for (let i = 0; i < 50; i++) {
    d.query('INSERT INTO oracle_documents VALUES (?, ?, ?)').run(`doc-${i}`, '["a"]', i);
    d.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(`doc-${i}`, `text ${i} zebra`, 'a');
  }
  return d;
}
const plan = (d: Database, sql: string, ...a: unknown[]) => (d.query(`EXPLAIN QUERY PLAN ${sql}`).all(...a as any[]) as Array<{ detail: string }>).map((r) => r.detail).join(' | ');

test('same rows as the old scan, through the index where SQLite allows one', () => {
  const d = db();
  const indexed = ensureFtsIdIndex(d); // SQLite 3.55 refuses it: fts-index-refused.test.ts
  expect((d.query(FTS_CONTENT_BY_ID).get('doc-7') as { content: string }).content).toBe('text 7 zebra');
  if (indexed) expect(plan(d, FTS_CONTENT_BY_ID, 'doc-7')).toContain('idx_oracle_fts_content_c0');
  const joined = d.query(`SELECT d.id, f.content FROM oracle_documents d LEFT JOIN ${FTS_BY_ID} f ON f.id = d.id ORDER BY d.indexed_at DESC LIMIT 3`).all();
  expect(joined).toEqual([{ id: 'doc-49', content: 'text 49 zebra' }, { id: 'doc-48', content: 'text 48 zebra' }, { id: 'doc-47', content: 'text 47 zebra' }]);
  if (indexed) expect(plan(d, `SELECT f.content FROM oracle_documents d LEFT JOIN ${FTS_BY_ID} f ON f.id = d.id`)).toContain('idx_oracle_fts_content_c0');
});

test('delete by id removes the row from search and passes the FTS integrity check', () => {
  const d = db();
  ensureFtsIdIndex(d);
  d.query(FTS_DELETE_BY_ID).run('doc-3');
  expect(d.query(FTS_CONTENT_BY_ID).get('doc-3')).toBeNull();
  expect((d.query("SELECT count(*) AS c FROM oracle_fts WHERE oracle_fts MATCH 'zebra'").get() as { c: number }).c).toBe(49);
  expect(() => d.run("INSERT INTO oracle_fts(oracle_fts) VALUES('integrity-check')")).not.toThrow();
});

test('migration 0042 triggers: delete and changed-concepts sync find the row by rowid', () => {
  const d = db();
  const sql = fs.readFileSync(path.join(`${import.meta.dir}/../../../src/search/__tests__`, '../../db/migrations/0042_fts_content_id_index.sql'), 'utf8');
  for (const stmt of sql.split('--> statement-breakpoint')) if (stmt.replace(/--.*$/gm, '').trim()) d.run(stmt);
  d.query('UPDATE oracle_documents SET concepts = ? WHERE id = ?').run('["b"]', 'doc-9');
  expect((d.query(FTS_CONTENT_BY_ID).get('doc-9') as { concepts: string }).concepts).toBe('["b"]');
  d.query('DELETE FROM oracle_documents WHERE id = ?').run('doc-9');
  expect(d.query(FTS_CONTENT_BY_ID).get('doc-9')).toBeNull();
  expect(() => d.run("INSERT INTO oracle_fts(oracle_fts) VALUES('integrity-check')")).not.toThrow();
});
