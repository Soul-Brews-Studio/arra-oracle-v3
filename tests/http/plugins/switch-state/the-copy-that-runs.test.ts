// Switching off reaches the copy the loader runs, in whichever folder it is, and an older copy in a later folder does not take its place.
import { afterEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { scanPluginDirs } from '@/catalog/installed.ts';
import { savedChoices, forgetPluginChoice } from '@/catalog/state.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const ENV = { ORACLE_MCP_HTTP_TOKEN: 'zz-master', ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ARRA_ADMIN_LOGINS: undefined };
let undo = () => {};
let madeDirs: string[] = [];
afterEach(() => { undo(); undo = () => {}; });
const says = (word: string) => `export default () => ({ ok: true, body: { copy: '${word}' } });\n`;
const enabledIn = (dir: string) => JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8')).enabled;

async function twoCopies() {
  const [first, second, elsewhere] = [tempDir('zz-first-'), tempDir('zz-second-'), tempDir('zz-elsewhere-')];
  undo = setEnv({ ...ENV, ARRA_PLUGIN_DIRS: elsewhere });
  madeDirs = [first, second];
  const manifest = { name: 'zz-twice', api: { path: '/api/zz-twice' } };
  const runs = pluginDir(first, 'some-other-folder-name', manifest, says('first'));
  const older = pluginDir(second, 'zz-twice', manifest, says('second'));
  const unrelated = pluginDir(elsewhere, 'zz-twice', manifest, says('elsewhere')); // where the route used to look
  const runtime = await loadUnifiedPlugins({ dirs: [first, second] });
  const app = createApp({ unifiedPlugins: runtime });
  const ask = async () => { const res = await app.handle(new Request('http://localhost/api/zz-twice')); return res.status === 200 ? (await res.json() as { copy: string }).copy : res.status; };
  const send = async (method: string, path: string, enabled: boolean) => (await app.handle(new Request(`http://localhost/api/plugins/${path}`, { method, headers: { authorization: 'Bearer zz-master', 'content-type': 'application/json' }, body: JSON.stringify({ enabled }) }))).status;
  return { runs, older, unrelated, runtime, ask, send };
}

test('off is off: no copy answers, also after a reload; on brings the same copy back', async () => {
  const { runs, older, unrelated, ask, send, runtime } = await twoCopies();
  expect(await ask()).toBe('first');
  expect(await send('POST', 'zz-twice/toggle', false)).toBe(200);
  expect([enabledIn(runs), enabledIn(older), enabledIn(unrelated)]).toEqual([false, undefined, undefined]);
  expect(await ask()).toBe(404);
  await runtime.reload();
  expect(await ask()).toBe(404);
  expect(await send('POST', 'zz-twice/toggle', true)).toBe(200);
  expect(await ask()).toBe('first');
});

test('a plugin that comes with arra is switched by a saved choice, not by writing the checkout', async () => {
  undo = setEnv(ENV);
  const shipped = join(process.cwd(), 'src/plugins');
  const file = readFileSync(join(shipped, 'arra/plugin.json'), 'utf8');
  const runtime = await loadUnifiedPlugins({ dirs: [shipped] });
  const app = createApp({ unifiedPlugins: runtime });
  const res = await app.handle(new Request('http://localhost/api/plugins/arra/toggle', { method: 'POST', headers: { authorization: 'Bearer zz-master', 'content-type': 'application/json' }, body: '{"enabled":false}' }));
  expect(res.status).toBe(200);
  expect(savedChoices()?.arra).toEqual({ enabled: false });
  expect(readFileSync(join(shipped, 'arra/plugin.json'), 'utf8')).toBe(file);
  forgetPluginChoice('arra');
});

test('the catalog shows the same copy, as off', async () => {
  const { send } = await twoCopies();
  const dirs = [...madeDirs];
  expect(scanPluginDirs(dirs).map((plugin) => [plugin.manifestEnabled, plugin.dir.startsWith(dirs[0]!)])).toEqual([[true, true]]);
  expect(await send('POST', 'zz-twice/toggle', false)).toBe(200);
  expect(scanPluginDirs(dirs).map((plugin) => [plugin.manifestEnabled, plugin.dir.startsWith(dirs[0]!)])).toEqual([[false, true]]);
});
