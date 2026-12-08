/** While ORACLE_PLUGIN_INDEX is set it wins over plugin-indexes.json: the list says source env, and add, remove and default answer 409 naming the variable. */
import { afterAll, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const env = multiIndexEnv();
const fake = env.serve(indexOf(plug('one')));
process.env.ORACLE_PLUGIN_INDEX = fake.url;
afterAll(() => env.restore());

test('GET shows the env entry and the override', async () => {
  const { json } = await env.get('/api/plugins/indexes');
  expect(json.override).toBe('ORACLE_PLUGIN_INDEX');
  expect(json.indexes).toMatchObject([{ source: 'env', url: fake.url, private: false, count: 1 }]);
});

test('POST, DELETE and PUT default are 409 with a message about the variable, and write nothing', async () => {
  for (const [method, path, body] of [
    ['POST', '/api/plugins/indexes', { name: 'fleet', url: 'https://a.example/i.json' }],
    ['DELETE', '/api/plugins/indexes/fleet', undefined],
    ['PUT', '/api/plugins/indexes/default', { include: false }],
  ] as const) {
    const res = await env.call(method, path, body);
    expect(res.status).toBe(409);
    expect(res.json.error).toContain('ORACLE_PLUGIN_INDEX');
  }
  expect(existsSync(join(env.dataDir, 'plugin-indexes.json'))).toBe(false);
});
