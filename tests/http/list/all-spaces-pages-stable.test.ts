// The Feed under "Everything" (#3299) pages across spaces: newest first, every note exactly once, even where notes of
// different spaces share the very same indexed_at (the order breaks ties by tenant and file, so no page repeats or skips).
import { expect, test } from 'bun:test';
import { ask, EVERYTHING } from '@tests/_support/all-spaces-kit.ts';

test('pages of 4 walk every space newest first, each note once', async () => {
  const seen: Array<{ id: string; indexed_at: number }> = [];
  let total = -1;
  for (let offset = 0; offset < 40; offset += 4) {
    const { status, body } = await ask(`/api/list?limit=4&offset=${offset}`, EVERYTHING);
    expect(status).toBe(200);
    total = body.total;
    if (body.results.length === 0) break;
    seen.push(...body.results);
  }
  expect(seen).toHaveLength(total);
  expect(new Set(seen.map((row) => row.id)).size).toBe(total);
  const times = seen.map((row) => row.indexed_at);
  expect(times).toEqual([...times].sort((a, b) => b - a));
});

test('the same page asked twice is the same page', async () => {
  const one = await ask('/api/list?limit=5&offset=5', EVERYTHING);
  const two = await ask('/api/list?limit=5&offset=5', EVERYTHING);
  expect(two.body.results.map((row: { id: string }) => row.id)).toEqual(one.body.results.map((row: { id: string }) => row.id));
});
