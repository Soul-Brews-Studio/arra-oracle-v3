/** #3125: a server with no embedder plugin never writes the vector config, and a plugin without `server` is not registered. */
import { afterAll, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { listEmbedders } from '@/vector/embedder-registry.ts';
import { sandbox, writePlugin } from '@tests/helpers/embedder-plugin-fixture.ts';

const box = sandbox();
afterAll(box.restore);

test('no plugin, a plain plugin and an embedder block without a server leave vector-server.json uncreated', async () => {
  await box.load();
  writePlugin(box.root, 'plain', { embedder: undefined });
  const withoutServer = writePlugin(box.root, 'no-server');
  await Bun.write(join(withoutServer, 'plugin.json'), JSON.stringify({ name: 'no-server', version: '1.0.0', entry: 'serve.ts', embedder: { contract: 1, models: [] } }));
  const runtime = await box.load();
  expect(runtime.pluginCount).toBe(2);
  expect(runtime.embedders).toEqual([]);
  expect(listEmbedders()).toEqual([]);
  expect(existsSync(join(box.dataDir, 'vector-server.json'))).toBe(false);
});
