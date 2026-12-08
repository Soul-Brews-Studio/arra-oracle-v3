/** #3125: a service the user registered under the same name is never overwritten or removed by a plugin. */
import { afterAll, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { Elysia } from 'elysia';
import list from '@/routes/vector/embedders.ts';
import { registerEmbedder } from '@/vector/embedder-registry.ts';
import { sandbox, writePlugin } from '@tests/helpers/embedder-plugin-fixture.ts';

const box = sandbox();
afterAll(box.restore);

test('a user-registered embed:<plugin> keeps its endpoint, the plugin is skipped with a warning, and unloading leaves it alone', async () => {
  registerEmbedder({ name: 'embed:embed-fx', endpoint: 'http://192.0.2.7:9000', model: 'mine' });
  const dir = writePlugin(box.root, 'embed-fx');
  const get = async () => (await new Elysia().use(list).handle(new Request('http://local/api/vector/embedders'))).json();

  const runtime = await box.load();
  expect((await get()).embedders).toEqual([{ name: 'embed:embed-fx', endpoint: 'http://192.0.2.7:9000', model: 'mine', enabled: true }]);
  const warning = box.warnings.find((line) => line.includes('embed:embed-fx'));
  expect(warning).toContain('not overwritten');

  rmSync(dir, { recursive: true, force: true });
  await runtime.reload();
  expect((await get()).embedders).toHaveLength(1);
});
