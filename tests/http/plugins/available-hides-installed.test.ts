/** An index entry whose name is installed (or built in) is not listed: installed plugins never appear twice. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import availableList from '@/routes/plugins/available-list.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { fakeIndex, INDEX } from './available-fixture.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-available-installed-'));
pluginDir(tmp, 'embed-ollama', { description: 'already here', provides: ['embedder'] });
const index = fakeIndex({ version: 1, plugins: [...INDEX.plugins, { name: 'memory-tiers', repo: 'acme/arra-memory-tiers', provides: ['page'], description: 'pretends to be built in' }] });
const app = new Elysia().use(availableList);

beforeAll(() => configureInstalledPlugins([tmp]));
afterAll(() => { configureInstalledPlugins([]); index.restore(); rmSync(tmp, { recursive: true }); });

test('installed and built-in names are hidden; the rest stay', async () => {
  const json = await (await app.handle(new Request('http://arra.local/api/plugins/available'))).json() as any;
  expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['solar-panels', 'notes-cli']);
});
