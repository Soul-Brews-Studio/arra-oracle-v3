// A published plugin whose new route this arra does not know is closed (tests/build/published-plugins-judged.test.ts); the start says so, once per plugin.
import { expect, test } from 'bun:test';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

test('the log names a closed route of a published plugin that nobody judged', async () => {
  const root = tempDir('zz-logged-');
  pluginDir(root, 'views', { apiRoutes: [{ path: '/api/zz-new', methods: ['GET'], handler: 'default' }] });
  const said: string[] = [];
  const runtime = await loadUnifiedPlugins({ dirs: [root], warn: (message) => said.push(message) });
  await runtime.stop();
  expect(said.filter((line) => line.includes('closed to everybody but the owner') && line.includes('GET /api/zz-new'))).toHaveLength(1);
});

test('the log names a route that says it is open and that core closes all the same', async () => {
  const root = tempDir('zz-logged-');
  pluginDir(root, 'zz-wide', { apiRoutes: [{ path: '/api/:x', methods: ['GET'], handler: 'default', masterOnly: false }] });
  const said: string[] = [];
  const runtime = await loadUnifiedPlugins({ dirs: [root], warn: (message) => said.push(message) });
  await runtime.stop();
  expect(said.filter((line) => line.includes('although plugin.json says "masterOnly": false: GET /api/:x'))).toHaveLength(1);
});
