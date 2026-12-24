// #3157: a moved tool its plugin keeps off remote MCP (`remote: false`) says so on /mcp; stdio serves it.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { withMoved } from '@/catalog/moved.ts';
import { proxyEnv } from './support/mcp-http.ts';
import { HEAD, MOVED, TOOL, askRemote, askStdio } from './support/moved-tool.ts';
import { pluginFixture } from './support/remote-plugins.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => restore());

test('/mcp: installed and on, but the plugin keeps the tool off remote MCP; stdio runs it', () => withMoved(MOVED, async () => {
  const fixture = pluginFixture('zzmoved', [{ name: TOOL, remote: false }]);
  try {
    const runtime = await fixture.load();
    expect(await askRemote(runtime)).toEqual({
      isError: true,
      text: `${HEAD}, which is installed and on, but keeps the tool off remote MCP (remote: false in its plugin.json): call it over stdio MCP`,
    });
    const local = await askStdio(runtime);
    expect(local.isError).toBeUndefined();
    expect(JSON.parse(local.text)).toEqual({ hello: 'nobody' });
  } finally {
    fixture.cleanup();
  }
}));
