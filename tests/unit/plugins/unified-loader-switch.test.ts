/**
 * The catalog's switch (src/catalog/catalog.ts pluginSwitch, wired at start by src/catalog/boot.ts) decides whether
 * an installed plugin loads: a plugin turned off in the Plugins page or with oracle_plugin_set registers nothing, the
 * same as `enabled: false` in its plugin.json.
 */
import { afterEach, expect, test } from 'bun:test';
import { join } from 'node:path';
import { loadUnifiedPlugins, setUnifiedPluginSwitch } from '@/plugins/unified-loader.ts';

const dirs = [join(process.cwd(), 'docs/examples')];
afterEach(() => setUnifiedPluginSwitch(null));

test('a plugin the switch turns off registers nothing; switched back, it registers again', async () => {
  setUnifiedPluginSwitch((name, manifestEnabled) => name !== 'canvas-inspector' && manifestEnabled);
  expect((await loadUnifiedPlugins({ dirs })).menu).toEqual([]);
  setUnifiedPluginSwitch((_name, manifestEnabled) => manifestEnabled);
  expect((await loadUnifiedPlugins({ dirs })).menu.map((m) => m.plugin)).toEqual(['canvas-inspector']);
});
