// #3157: a moved tool whose plugin is installed, on and healthy, but turns that tool off in its plugin.json, says so.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { withMoved } from '@/catalog/moved.ts';
import { proxyEnv } from './support/mcp-http.ts';
import { HEAD, MOVED, TOOL, askRemote, askStdio } from './support/moved-tool.ts';
import { pluginFixture } from './support/remote-plugins.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => restore());

test('stdio and /mcp: installed and on, but its plugin.json does not serve the tool', () => withMoved(MOVED, async () => {
  const fixture = pluginFixture('zzmoved', [{ name: TOOL, enabled: false }, { name: 'zz_kept_tool' }]);
  try {
    const runtime = await fixture.load();
    expect(runtime.pluginStatuses()).toEqual([{ name: 'zzmoved', status: 'ok' }]);
    const notListed = { isError: true, text: `${HEAD}, which is installed and on, but does not serve the tool: its plugin.json does not list it, or turns it off` };
    expect(await askStdio(runtime)).toEqual(notListed);
    expect(await askRemote(runtime)).toEqual(notListed);
  } finally {
    fixture.cleanup();
  }
}));
