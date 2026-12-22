// The keyword leg of a search as parts or as files (#3466): the file pool holds the best part of each file, in the same order.
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { onePerSourceFile } from '@/search/one-per-file.ts';
import { keywordPoolSql } from '@/search/keyword-pool.ts';

const db = new Database(':memory:');
db.run('CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, type TEXT, source_file TEXT, concepts TEXT, project TEXT)');
db.run('CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY, content TEXT)');
db.run('CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts)');
const put = (id: string, file: string | null, text: string, type = 'learning') => {
  db.run('INSERT INTO oracle_documents VALUES (?, ?, ?, ?, NULL)', [id, type, file, '[]']);
  db.run('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)', [id, text, '']);
};
// 400 files; the first ten have 40 strong parts each and would fill a pool of 200 parts alone.
for (let f = 0; f < 400; f++) for (let p = 0; p < (f < 10 ? 40 : 1); p++) put(`f${f}-${p}`, `f${f}.md`, `quillwort ${'fern '.repeat(f < 10 ? p % 5 : 6 + (f % 30))}`);
put('loose-1', '', 'quillwort'); put('loose-2', '', 'quillwort'); put('loose-3', null, 'quillwort'); put('hidden', 'h.md', 'quillwort', 'secret');

type Row = { id: string; source_file: string | null; score: number; content: string };
const read = (perFile: boolean, limit: number) => db.query(keywordPoolSql("d.type <> 'secret'", perFile)).all('quillwort', limit) as Row[];

test('200 files where 200 parts hold few', () => {
  const parts = onePerSourceFile(read(false, 200)), files = read(true, 200);
  expect(parts.length).toBeLessThan(20);
  expect(files).toHaveLength(200);
  expect(onePerSourceFile(files)).toEqual(files);
  expect(files.some((row) => row.id === 'hidden')).toBe(false);
  expect(files.filter((row) => row.id.startsWith('loose')).length).toBe(3); // no file: each stays
  expect(files[0]!.content).toContain('quillwort');
});

test('each file is there with its best score, best first, and all of them when they fit', () => {
  const best = new Map<string, number>();
  for (const row of read(false, 100_000)) { const key = row.source_file || row.id; best.set(key, Math.min(best.get(key) ?? 0, row.score)); }
  const files = read(true, 100_000);
  expect(new Map(files.map((row) => [row.source_file || row.id, row.score]))).toEqual(best);
  expect(files.map((row) => row.score)).toEqual(files.map((row) => row.score).toSorted((a, b) => a - b));
});
