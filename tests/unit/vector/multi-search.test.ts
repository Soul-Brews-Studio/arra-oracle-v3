import { expect, test } from 'bun:test';
import { searchEveryModel } from '@/vector/multi-search.ts';

const hits = (...ids: string[]) => ids.map((id, i) => ({ id, score: 1 - i / 10 }));

test('fuses collections that answered and reports what each one did', async () => {
  const out = await searchEveryModel(['gemma', 'bge'], {
    searchOne: async (key) => (key === 'gemma' ? hits('a', 'b') : hits('c', 'a')),
  });
  expect(out.results.map((r) => r.id)).toEqual(['a', 'c', 'b']);
  expect(out.models).toEqual([{ key: 'gemma', hits: 2 }, { key: 'bge', hits: 2 }]);
});

test('an empty collection is skipped as "empty"; one that matched nothing is not', async () => {
  const rows: Record<string, number> = { blank: 0, quiet: 500 };
  const out = await searchEveryModel(['gemma', 'blank', 'quiet'], {
    searchOne: async (key) => (key === 'gemma' ? hits('a') : []),
    rows: async (key) => rows[key],
  });
  expect(out.models).toEqual([
    { key: 'gemma', hits: 1 },
    { key: 'blank', hits: 0, skipped: 'empty' },
    { key: 'quiet', hits: 0 },
  ]);
  expect(out.failures).toEqual([]);
});

test('an unreachable collection is skipped with its reason, the search still answers', async () => {
  const out = await searchEveryModel(['gemma', 'down'], {
    searchOne: async (key) => { if (key === 'down') throw new Error('connection refused'); return hits('a'); },
  });
  expect(out.results.map((r) => r.id)).toEqual(['a']);
  expect(out.models[1]).toEqual({ key: 'down', hits: 0, skipped: 'connection refused' });
  expect(out.failures).toHaveLength(1);
});

test('a failing row count does not turn an empty answer into an error', async () => {
  const out = await searchEveryModel(['x'], { searchOne: async () => [], rows: async () => { throw new Error('boom'); } });
  expect(out.models).toEqual([{ key: 'x', hits: 0 }]);
});
