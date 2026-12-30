// #3157: a moved tool whose plugin is installed but switched off says so, and how to switch it on (it said "not installed").
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { withMoved } from '@/catalog/moved.ts';
import { setUnifiedPluginSwitch } from '@/plugins/unified-loader.ts';
import { proxyEnv } from './support/mcp-http.ts';
import { HEAD, MOVED, TOOL, askRemote, askStdio } from './support/moved-tool.ts';
import { pluginFixture } from './support/remote-plugins.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => { restore(); setUnifiedPluginSwitch(null); });

const SWITCHED_OFF = `${HEAD}, which is installed but switched off. Switch it on: oracle_plugin_set { name: "zzmoved", enabled: true }, or the Studio Plugins page`;

test('off in its plugin.json: stdio and /mcp say switched off, and how to switch it on', () => withMoved(MOVED, async () => {
  const fixture = pluginFixture('zzmoved', [{ name: TOOL }], { enabled: false });
  try {
    const runtime = await fixture.load();
    expect(await askStdio(runtime)).toEqual({ isError: true, text: SWITCHED_OFF });
    expect(await askRemote(runtime)).toEqual({ isError: true, text: SWITCHED_OFF });
  } finally {
    fixture.cleanup();
  }
}));

test('turned off by the catalog switch the server wires into the loader: the same answer', () => withMoved(MOVED, async () => {
  const fixture = pluginFixture('zzmoved', [{ name: TOOL }]);
  try {
    setUnifiedPluginSwitch((name, manifestEnabled) => name !== 'zzmoved' && manifestEnabled);
    const runtime = await fixture.load();
    expect(await askStdio(runtime)).toEqual({ isError: true, text: SWITCHED_OFF });
    expect(await askRemote(runtime)).toEqual({ isError: true, text: SWITCHED_OFF });
  } finally {
    fixture.cleanup();
  }
}));
