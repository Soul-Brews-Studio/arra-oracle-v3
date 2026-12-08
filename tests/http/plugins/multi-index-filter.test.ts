/** ?index=<name> keeps the rows that index supplied (after first-wins), and an unknown name is an empty list with a warning. */
import { afterAll, expect, test } from 'bun:test';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const env = multiIndexEnv();
const a = env.serve(indexOf(plug('one'), plug('shared', 'a/shared')));
const b = env.serve(indexOf(plug('shared', 'b/shared'), plug('two')));
env.writeIndexes({ indexes: [{ name: 'a', url: a.url }, { name: 'b', url: b.url }], includeDefault: false });
afterAll(() => env.restore());

test('?index= narrows to one index', async () => {
  const names = async (q: string) => (await env.get(`/api/plugins/available${q}`)).json.plugins.map((p: { name: string }) => p.name);
  expect(await names('')).toEqual(['one', 'shared', 'two']);
  expect(await names('?index=a')).toEqual(['one', 'shared']);
  expect(await names('?index=b')).toEqual(['two']);
});

test('it combines with ?q=, and the indexes list stays whole', async () => {
  const { json } = await env.get('/api/plugins/available?index=a&q=one');
  expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['one']);
  expect(json.indexes.map((i: { name: string }) => i.name)).toEqual(['a', 'b']);
});

test('an unknown index name is an empty list, 200, with a warning', async () => {
  const { status, json } = await env.get('/api/plugins/available?index=nope');
  expect(status).toBe(200);
  expect(json.plugins).toEqual([]);
  expect(json.warnings).toEqual(['no plugin index is named "nope"']);
});
