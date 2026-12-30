// The keyword leg of a search as parts or as files (#3466): the file pool holds the best part of each file, in the same order.
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { blendRows } from '@/search/blend.ts';
import { onePerSourceFile } from '@/search/one-per-file.ts';
import { keywordPool } from '@/search/keyword-pool.ts';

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
const read = (perFile: boolean, limit: number) => keywordPool(db, "d.type <> 'secret'", ['quillwort'], limit, perFile) as Row[];

const fileOf = (row: Row) => row.source_file || row.id;

test('200 files where 200 parts hold few, and the 200 parts beside them', () => {
  const parts = read(false, 200), pool = read(true, 200), files = onePerSourceFile(pool);
  expect(onePerSourceFile(parts).length).toBeLessThan(20);
  expect(files).toHaveLength(200);
  expect(pool.map((row) => row.id)).toEqual(expect.arrayContaining(parts.map((row) => row.id)));
  expect(pool.length).toBe(200 + parts.length - onePerSourceFile(parts).length); // nothing else, nothing twice
  expect(pool.some((row) => row.id === 'hidden')).toBe(false);
  expect(pool.filter((row) => row.id.startsWith('loose')).length).toBe(3); // no file: each stays
  expect(pool[0]!.content).toContain('quillwort');
});

test('each file is there with its best score, best first, and all of them when they fit', () => {
  const best = new Map<string, number>();
  for (const row of read(false, 100_000)) best.set(fileOf(row), Math.min(best.get(fileOf(row)) ?? 0, row.score));
  const pool = read(true, 100_000);
  expect(new Map(onePerSourceFile(pool).map((row) => [fileOf(row), row.score]))).toEqual(best);
  expect(pool.map((row) => row.score)).toEqual(pool.map((row) => row.score).toSorted((a, b) => a - b));
});

test('the ranking stops at its 10,000th part, and not before', () => {
  db.transaction(() => {
    for (let i = 0; i < 9_990; i++) put(`heap-${i}`, `heap${i % 5}.md`, 'bugloss');
    put('near', 'near.md', `bugloss ${'fern '.repeat(10)}`);
    for (let i = 0; i < 20; i++) put(`tail-${i}`, `heap${i % 5}.md`, `bugloss ${'fern '.repeat(20)}`);
    put('past', 'past.md', `bugloss ${'fern '.repeat(30)}`);
  })();
  const ids = (keywordPool(db, '1=1', ['bugloss'], 200, true) as Row[]).map((row) => row.id);
  expect(ids).toContain('near'); // the 9,991st part
  expect(ids).not.toContain('past'); // the 10,012th
});

test('notes without a file are each their own file, also past the best parts', () => {
  for (let i = 0; i < 4; i++) put(`top-${i}`, 'top.md', 'toadflax');
  for (const [id, file] of [['none-1', null], ['none-2', null], ['blank-1', ''], ['blank-2', '']] as const) put(id, file, `toadflax ${'fern '.repeat(9)}`);
  const pool = keywordPool(db, '1=1', ['toadflax'], 5, true) as Array<Row & { place: number }>;
  expect(pool.map((row) => row.id)).toEqual(['top-0', 'top-1', 'top-2', 'top-3', 'none-1', 'none-2', 'blank-1', 'blank-2']);
  expect(pool.map((row) => row.place)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]); // equal scores: the order of the index
});

test('the blend scores a part by its place, and the place stays inside', () => {
  const rows = blendRows([{ id: 'x', score: 0.5, source: 'fts', place: 299 }], [{ id: 'y', score: 0.1, source: 'vector' }], () => 1);
  const row = rows.find((hit) => hit.id === 'x');
  expect(row!.score).toBeCloseTo((0.5 * 0.7 + 0.3 / 300) / 2, 10);
  expect(row).not.toHaveProperty('place');
});
