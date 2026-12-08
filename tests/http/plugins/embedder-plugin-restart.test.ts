/** #3125: the registry follows the plugins across restarts: a user's switch survives, an entry whose plugin was uninstalled while the server was down is removed. */
import { afterAll, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { getEmbedder, listEmbedders, registerEmbedder } from '@/vector/embedder-registry.ts';
import { sandbox, writePlugin } from '@tests/helpers/embedder-plugin-fixture.ts';

const box = sandbox();
afterAll(box.restore);

test('disabling the plugin service by hand survives the next load; a plugin uninstalled while down is unregistered at the next boot', async () => {
  const dir = writePlugin(box.root, 'embed-fx');
  await box.load();
  registerEmbedder({ ...getEmbedder('embed:embed-fx')!, enabled: false });
  await box.load(); // a restart
  expect(getEmbedder('embed:embed-fx')).toMatchObject({ plugin: 'embed-fx', enabled: false });

  registerEmbedder({ name: 'mine', endpoint: 'http://192.0.2.7:9000' }); // a user service: no plugin field
  rmSync(dir, { recursive: true, force: true }); // uninstalled while the server was down
  await box.load();
  expect(listEmbedders().map((item) => item.name)).toEqual(['mine']);
});
