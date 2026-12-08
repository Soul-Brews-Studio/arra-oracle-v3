/** #3125: a plugin with `server` + `embedder` is an embedding service while it is loaded, and is gone when it is unloaded. */
import { afterAll, expect, test } from 'bun:test';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import list from '@/routes/vector/embedders.ts';
import { BASE_URL, sandbox, writePlugin } from '@tests/helpers/embedder-plugin-fixture.ts';

const box = sandbox();
afterAll(box.restore);

const embedders = async () => (await new Elysia().use(list).handle(new Request('http://local/api/vector/embedders'))).json();

test('GET /api/vector/embedders lists embed:<plugin> after load, with the plugin server route prefix, and not after unload', async () => {
  expect((await embedders()).embedders).toEqual([]);
  const dir = writePlugin(box.root, 'embed-fx');

  const runtime = await box.load();
  expect(runtime.embedders.map((item) => item.plugin)).toEqual(['embed-fx']);
  expect((await embedders()).embedders).toEqual([
    { name: 'embed:embed-fx', endpoint: `${BASE_URL}/api/plugins/embed-fx/server`, model: 'fx-model', plugin: 'embed-fx', enabled: true },
  ]);
  expect(existsSync(join(box.dataDir, 'vector-server.json'))).toBe(true); // the sandbox data dir, not the real one

  rmSync(dir, { recursive: true, force: true });
  await runtime.reload();
  expect(runtime.embedders).toEqual([]);
  expect((await embedders()).embedders).toEqual([]);
});
