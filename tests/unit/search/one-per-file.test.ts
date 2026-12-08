import { afterEach, expect, test } from 'bun:test';
import { onePerSourceFile } from '@/search/one-per-file.ts';

const rows = [
  { id: 'a1', source_file: 'a.md' },
  { id: 'a2', source_file: 'a.md' },
  { id: 'b1', source_file: 'b.md' },
  { id: 'x', source_file: '' },
  { id: 'y' },
  { id: 'a3', source_file: 'a.md' },
];

afterEach(() => { delete process.env.ORACLE_SEARCH_ALL_CHUNKS; });

test('keeps the first (best) chunk per source file, and every result without a file', () => {
  expect(onePerSourceFile(rows).map((r) => r.id)).toEqual(['a1', 'b1', 'x', 'y']);
});

test('ORACLE_SEARCH_ALL_CHUNKS=1 keeps every chunk', () => {
  process.env.ORACLE_SEARCH_ALL_CHUNKS = '1';
  expect(onePerSourceFile(rows)).toHaveLength(rows.length);
});
