/** Without ORACLE_PLUGIN_INDEX, <data dir>/plugin-indexes.json names the sources; includeDefault (default true) appends the public default last. */
import { afterAll, expect, test } from 'bun:test';
import { setDefaultIndexUrl } from '@/catalog/index-sources.ts';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const env = multiIndexEnv();
const fleet = env.serve(indexOf(plug('fleet-tool'), plug('shared', 'fleet/shared')));
const pub = env.serve(indexOf(plug('public-tool'), plug('shared', 'public/shared')));
setDefaultIndexUrl(pub.url);
afterAll(() => env.restore());

test('includeDefault false: only the file\'s indexes, named as written', async () => {
  env.fresh();
  env.writeIndexes({ indexes: [{ name: 'fleet', url: fleet.url }], includeDefault: false });
  const { json } = await env.get();
  expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['fleet-tool', 'shared']);
  expect(json.indexes.map((i: { name: string }) => i.name)).toEqual(['fleet']);
  expect(pub.hits.count).toBe(0);
});

test('includeDefault omitted: the default index comes last and loses a shared name', async () => {
  env.fresh();
  env.writeIndexes({ indexes: [{ name: 'fleet', url: fleet.url }] });
  const { json } = await env.get();
  expect(json.indexes.map((i: { name: string }) => i.name)).toEqual(['fleet', 'default']);
  expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['fleet-tool', 'shared', 'public-tool']);
  expect(json.plugins.find((p: { name: string }) => p.name === 'shared')).toMatchObject({ repo: 'fleet/shared', index: 'fleet' });
});

test('a name left out is the URL\'s host; the env var beats the file', async () => {
  env.fresh();
  env.writeIndexes({ indexes: [{ url: fleet.url }], includeDefault: false });
  expect((await env.get()).json.indexes[0].name).toBe(new URL(fleet.url).host);
  process.env.ORACLE_PLUGIN_INDEX = pub.url;
  expect((await env.get()).json.indexes.map((i: { url: string }) => i.url)).toEqual([pub.url]);
  delete process.env.ORACLE_PLUGIN_INDEX;
});

test('a file with no indexes: the public default alone', async () => {
  env.fresh();
  env.writeIndexes({});
  const { json } = await env.get();
  expect(json.indexes.map((i: { name: string }) => i.name)).toEqual(['default']);
});
