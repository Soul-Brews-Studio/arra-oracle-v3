/**
 * #3466: what the file pool may take from the answer of the parts pool. No row of it gets a lower score. A row leaves only when
 * the list is full (200) of rows that score at least as high: files the parts pool never reached.
 */
import { expect, test } from 'bun:test';
import { control, put, sqlite } from '@tests/_support/thai-words-kit.ts';

const { handleSearch } = await import('@/server/handlers.ts');
sqlite.transaction(() => {
  for (let f = 0; f < 5; f++) for (let p = 0; p < 40; p++) put(`big${f}-${p}`, { text: 'sorrel', file: `big${f}` });
  for (let f = 0; f < 230; f++) put(`late${f}`, `sorrel ${'fern '.repeat(4 + (f % 3))}`);
  for (let i = 0; i < 1500; i++) put(`filler${i}`, 'moss on stone'); // the word is rare enough to score
  put('near-strong', 'rain');
  put('near-weak', 'snow');
})();

type Row = { id: string; score: number; source_file: string };
const answer = async (files: boolean) =>
  (await handleSearch('sorrel', 'all', 200, 0, 'hybrid', undefined, undefined, undefined, null, undefined, files)).results as unknown as Row[];

test('rows of the parts pool keep their score or are passed by 200 better ones', async () => {
  control.hits = [['near-strong', 0.9], ['big1-7', 0.8], ['late9', 0.7], ['near-weak', 0.01]];
  const parts = await answer(false), pool = await answer(true);
  const held = new Map(pool.map((row) => [row.source_file, row.score]));
  const left = parts.filter((row) => !held.has(row.source_file));
  for (const row of parts) if (held.has(row.source_file)) expect(held.get(row.source_file)!).toBeGreaterThanOrEqual(row.score);
  expect(pool).toHaveLength(200);
  expect(left.map((row) => row.id)).toEqual(['near-weak', 'home:near-weak', 'vaultx:near-weak']); // the store's weakest neighbours (two without a note)
  expect(pool.at(-1)!.score).toBeGreaterThan(left[0]!.score);
});
