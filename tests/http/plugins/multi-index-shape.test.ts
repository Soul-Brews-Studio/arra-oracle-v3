/** The answer's `indexes` list: one object per source, in order, with its name, redacted url, state, time and the entries it listed. */
import { afterAll, expect, test } from 'bun:test';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const env = multiIndexEnv();
const a = env.serve(indexOf(plug('one'), plug('two')));
const b = env.serve(indexOf(plug('two', 'b/two')));
env.writeIndexes({ indexes: [{ name: 'a', url: a.url }, { name: 'b', url: `${b.url}?sig=hidden` }], includeDefault: false });
afterAll(() => env.restore());

test('indexes is ordered and exact; index (singular) is still the first', async () => {
  const { json } = await env.get();
  expect(json.indexes).toEqual([
    { name: 'a', url: a.url, source: 'file', from: 'network', fetchedAt: expect.any(String), count: 2, private: false },
    { name: 'b', url: b.url, source: 'file', from: 'network', fetchedAt: expect.any(String), count: 1, private: false },
  ]);
  expect(json.index).toMatchObject({ url: a.url, from: 'network' });
  expect(json.count).toBe(2);
  expect(json.listed).toBe(2);
});

test('a query string on a source URL never reaches the answer', async () => {
  const { json } = await env.get();
  expect(JSON.stringify(json)).not.toContain('hidden');
});
