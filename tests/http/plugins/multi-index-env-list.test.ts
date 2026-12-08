/** ORACLE_PLUGIN_INDEX may list several URLs (commas or whitespace); they merge in order, the first to list a name wins, and rows carry their index. */
import { afterAll, expect, test } from 'bun:test';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const env = multiIndexEnv();
const first = env.serve(indexOf(plug('alpha'), plug('shared', 'first/shared')));
const second = env.serve(indexOf(plug('shared', 'second/shared'), plug('beta')));
afterAll(() => env.restore());

test('two URLs merge in order and the first source wins a shared name', async () => {
  for (const separator of [',', ' ', ' , ', '\n']) {
    env.fresh();
    process.env.ORACLE_PLUGIN_INDEX = `${first.url}${separator}${second.url}`;
    const { json } = await env.get();
    expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['alpha', 'shared', 'beta']);
    const shared = json.plugins.find((p: { name: string }) => p.name === 'shared');
    expect(shared).toMatchObject({ repo: 'first/shared', source: 'first/shared' });
    expect(json.plugins.map((p: { index: string }) => p.index)).toEqual(['127.0.0.1:' + new URL(first.url).port, '127.0.0.1:' + new URL(first.url).port, '127.0.0.1:' + new URL(second.url).port]);
  }
});

test('the order of the URLs is the order of precedence', async () => {
  env.fresh();
  process.env.ORACLE_PLUGIN_INDEX = `${second.url} ${first.url}`;
  const { json } = await env.get();
  expect(json.plugins.find((p: { name: string }) => p.name === 'shared').repo).toBe('second/shared');
});
