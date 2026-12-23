/** Register an index over HTTP, see it in the list and in /available, switch the default off, remove it: the file follows, atomically, and holds no token. */
import { afterAll, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setDefaultIndexUrl } from '@/catalog/index-sources.ts';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const env = multiIndexEnv();
const fleet = env.serve(indexOf(plug('fleet-tool')));
const pub = env.serve(indexOf(plug('public-tool')));
setDefaultIndexUrl(pub.url);
const file = () => JSON.parse(readFileSync(join(env.dataDir, 'plugin-indexes.json'), 'utf8'));
afterAll(() => env.restore());

test('add, list, remove', async () => {
  expect((await env.get('/api/plugins/indexes')).json.indexes.map((i: { name: string }) => i.name)).toEqual(['default']);

  const added = await env.call('POST', '/api/plugins/indexes', { name: 'fleet', url: fleet.url, tokenEnv: 'ARRA_PLUGIN_INDEX_TOKEN_FLEET' });
  expect(added.status).toBe(200);
  expect(added.json).toEqual({ ok: true, name: 'fleet', url: fleet.url, private: true });
  expect(file()).toEqual({ indexes: [{ name: 'fleet', url: fleet.url, tokenEnv: 'ARRA_PLUGIN_INDEX_TOKEN_FLEET' }], includeDefault: true });
  expect(readdirSync(env.dataDir).filter((f) => f.endsWith('.tmp'))).toEqual([]);

  const listed = (await env.get('/api/plugins/indexes')).json;
  expect(listed.override).toBeNull();
  expect(listed.indexes).toEqual([
    { name: 'fleet', url: fleet.url, source: 'file', private: true, from: expect.any(String), count: 1, fetchedAt: expect.any(String) },
    { name: 'default', url: pub.url, source: 'default', private: false, from: expect.any(String), count: 1, fetchedAt: expect.any(String) },
  ]);
  expect(JSON.stringify(listed.indexes)).not.toContain('ARRA_PLUGIN_INDEX_TOKEN_FLEET');
  expect((await env.get()).json.plugins.map((p: { name: string; index: string }) => `${p.index}/${p.name}`)).toEqual(['fleet/fleet-tool', 'default/public-tool']);

  expect((await env.call('PUT', '/api/plugins/indexes/default', { include: false })).json).toEqual({ ok: true, includeDefault: false });
  expect((await env.get('/api/plugins/indexes')).json.indexes.map((i: { name: string }) => i.name)).toEqual(['fleet']);

  expect((await env.call('DELETE', '/api/plugins/indexes/fleet')).json).toEqual({ ok: true, name: 'fleet' });
  expect(file()).toEqual({ indexes: [], includeDefault: false });
  expect((await env.call('DELETE', '/api/plugins/indexes/fleet')).status).toBe(404);
});

test('the file is never created by a refused add', async () => {
  const before = existsSync(join(env.dataDir, 'plugin-indexes.json'));
  expect((await env.call('POST', '/api/plugins/indexes', { name: 'Bad Name', url: fleet.url })).status).toBe(400);
  expect(existsSync(join(env.dataDir, 'plugin-indexes.json'))).toBe(before);
});
