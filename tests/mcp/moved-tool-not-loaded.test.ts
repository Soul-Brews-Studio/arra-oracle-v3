// #3157: a moved tool whose plugin folder is there and switched on, but which this server has not loaded, is not called "switched off".
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { withMoved } from '@/catalog/moved.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { proxyEnv } from './support/mcp-http.ts';
import { HEAD, MOVED, TOOL, askRemote, askStdio } from './support/moved-tool.ts';
import { pluginFixture } from './support/remote-plugins.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => restore());

test('stdio and /mcp: installed and on, not loaded yet (the folder arrived after the last load)', () => withMoved(MOVED, async () => {
  const fixture = pluginFixture('zzother', [{ name: 'zz_other_tool' }]);
  try {
    const runtime = await fixture.load();
    pluginDir(fixture.root, 'zzmoved', { mcpTools: [{ name: TOOL, description: 'late', inputSchema: { type: 'object' }, handler: 'default' }] });
    const notLoaded = { isError: true, text: `${HEAD}, which is installed and on, but is not loaded by this server yet: restart the server, or look in its log for why the plugin was skipped` };
    expect(await askStdio(runtime)).toEqual(notLoaded);
    expect(await askRemote(runtime)).toEqual(notLoaded);
  } finally {
    fixture.cleanup();
  }
}));
