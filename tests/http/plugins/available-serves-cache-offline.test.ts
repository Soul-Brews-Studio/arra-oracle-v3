/** With the index unreachable, the last fetched list still answers (from: stale, with a warning); the cache is on disk under the data dir. */
import { afterAll, expect, test } from 'bun:test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Elysia } from 'elysia';
import { forgetIndexMemo, indexCachePath } from '@/catalog/available.ts';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import availableList from '@/routes/plugins/available-list.ts';
import { fakeIndex } from './available-fixture.ts';

configureInstalledPlugins([]);
const index = fakeIndex();
const app = new Elysia().use(availableList);
const get = async () => await (await app.handle(new Request('http://arra.local/api/plugins/available'))).json() as any;
afterAll(() => index.restore());

test('the first answer is cached on disk, in the data dir', async () => {
  expect((await get()).index.from).toBe('network');
  expect(indexCachePath().startsWith(index.dataDir)).toBe(true);
  expect(existsSync(indexCachePath())).toBe(true);
});

test('when the index is down and the copy is old, the old copy answers with a warning', async () => {
  const cache = JSON.parse(readFileSync(indexCachePath(), 'utf8'));
  const old = Object.fromEntries(Object.entries(cache.sources).map(([url, copy]) => [url, { ...(copy as object), fetchedAt: Date.now() - 2 * 60 * 60 * 1000 }]));
  writeFileSync(indexCachePath(), JSON.stringify({ ...cache, sources: old }));
  index.down();
  forgetIndexMemo();
  const json = await get();
  expect(json.index.from).toBe('stale');
  expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['embed-ollama', 'solar-panels', 'notes-cli']);
  expect(json.warnings[0]).toContain('not refreshed');
});
