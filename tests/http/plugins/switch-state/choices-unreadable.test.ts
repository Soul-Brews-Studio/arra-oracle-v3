// The saved on/off choices cannot be read: nobody knows what was switched off, so only the required plugins stay on, one log line says why, and no change is written over them.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { pluginSwitch, readCatalog, setPlugin } from '@/catalog/catalog.ts';
import { PLUGIN_STATE_SETTING, forgetPluginChoice, readPluginState, savePluginChoice } from '@/catalog/state.ts';
import { getSetting, setSetting } from '@/db/index.ts';
import { loadUnifiedPlugins, setUnifiedPluginSwitch } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { consoleOf } from '@tests/_support/console-capture.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

let before: string | null;
beforeEach(() => { before = getSetting(PLUGIN_STATE_SETTING); setSetting(PLUGIN_STATE_SETTING, null); });
afterEach(() => { setSetting(PLUGIN_STATE_SETTING, before); readPluginState(); setUnifiedPluginSwitch(null); });
const BROKEN = ['{"zz-off":{"enabled":fal', '[]', '"text"', 'null'];

test('a plugin that was switched off does not come back, nor does any other; a missing row is no choice', () => {
  const required = readCatalog().find((plugin) => plugin.required)!.name;
  expect(pluginSwitch('zz-new', true)).toBe(true);
  for (const row of BROKEN) {
    setSetting(PLUGIN_STATE_SETTING, row);
    expect([row, pluginSwitch('zz-off', true), pluginSwitch('zz-new', true), pluginSwitch(required, true)]).toEqual([row, false, false, true]);
    expect(readCatalog().filter((plugin) => plugin.enabled && !plugin.required).map((plugin) => plugin.name)).toEqual([]);
  }
  setSetting(PLUGIN_STATE_SETTING, '{}');
  expect(pluginSwitch('zz-new', true)).toBe(true);
});

test('its route stops answering at once', async () => {
  const root = tempDir('zz-unreadable-');
  pluginDir(root, 'zz-routes', { api: { path: '/api/zz-routes' } });
  setUnifiedPluginSwitch(pluginSwitch);
  const app = createApp({ unifiedPlugins: await loadUnifiedPlugins({ dirs: [root] }) });
  const ask = async () => (await app.handle(new Request('http://localhost/api/zz-routes'))).status;
  expect(await ask()).toBe(200);
  setSetting(PLUGIN_STATE_SETTING, '{broken');
  expect(await ask()).toBe(404);
  setSetting(PLUGIN_STATE_SETTING, null);
  expect(await ask()).toBe(200);
});

test('one line in the log for each time it breaks, without what the row holds', async () => {
  const said = await consoleOf(() => {
    for (const row of ['{"zz-secret', '{}', '{"zz-secret']) { setSetting(PLUGIN_STATE_SETTING, row); for (let i = 0; i < 3; i += 1) pluginSwitch('zz-new', true); }
  });
  const lines = said.split('\n').filter((line) => line.startsWith('[plugins]'));
  expect(lines.length).toBe(2);
  expect(lines[0]).toContain('plugin_state) cannot be read');
  expect(said).not.toContain('zz-secret');
});

test('nothing is written over choices that could not be read', () => {
  setSetting(PLUGIN_STATE_SETTING, '{broken');
  expect(() => savePluginChoice('zz-new', { enabled: true })).toThrow('nothing was changed');
  expect(() => forgetPluginChoice('zz-new')).toThrow('nothing was changed');
  const known = readCatalog()[0]!.name;
  expect(() => setPlugin(known, { reset: true })).toThrow('nothing was changed');
  expect(getSetting(PLUGIN_STATE_SETTING)).toBe('{broken');
});
