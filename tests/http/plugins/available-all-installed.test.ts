/** An index that was fetched fine but lists only installed plugins is not "empty": `listed` and each index's `count` say how many it listed. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-all-installed-'));
for (const name of ['one', 'two', 'three']) pluginDir(tmp, name, { description: 'already here' });
const env = multiIndexEnv();
const full = env.serve(indexOf(plug('one'), plug('two'), plug('three')));
const empty = env.serve(indexOf());
const gone = env.serve(indexOf());
gone.down();
beforeAll(() => configureInstalledPlugins([tmp]));
afterAll(() => { configureInstalledPlugins([]); env.restore(); rmSync(tmp, { recursive: true }); });

test('3 listed, 3 installed: no plugins, listed 3, count 3 from the cache too', async () => {
  process.env.ORACLE_PLUGIN_INDEX = full.url;
  env.fresh();
  for (const from of ['network', 'cache']) {
    const { json } = await env.get();
    expect(json.plugins).toEqual([]);
    expect(json.count).toBe(0);
    expect(json.listed).toBe(3);
    expect(json.indexes).toMatchObject([{ from, count: 3 }]);
    expect(json.warnings).toEqual([]);
  }
});

test('an empty index lists 0, and an unreachable one is from none with a warning', async () => {
  process.env.ORACLE_PLUGIN_INDEX = empty.url;
  env.fresh();
  const ok = (await env.get()).json;
  expect([ok.listed, ok.indexes[0].from, ok.indexes[0].count, ok.warnings]).toEqual([0, 'network', 0, []]);
  process.env.ORACLE_PLUGIN_INDEX = gone.url;
  env.fresh();
  const bad = (await env.get()).json;
  expect([bad.listed, bad.indexes[0].from, bad.indexes[0].count]).toEqual([0, 'none', 0]);
  expect(bad.warnings).toHaveLength(1);
});
