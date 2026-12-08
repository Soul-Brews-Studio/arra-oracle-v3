// #3157: a tool that moved to a plugin answers on /mcp the same way as on stdio: with the plugin absent, the hint names the plugin and repo.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { withMoved } from '@/catalog/moved.ts';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { mcpApp, openSession, callTool, proxyEnv } from '@tests/mcp/support/mcp-http.ts';
import { pluginFixture } from '@tests/mcp/support/remote-plugins.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => restore());

const MOVED = { zzmoved: { repo: 'Soul-Brews-Studio/arra-zzmoved', paths: ['/api/zz-moved'], tools: ['zz_moved_tool'] } };

test('with the plugin absent, /mcp says where the tool went', () => withMoved(MOVED, async () => {
  const fixture = pluginFixture('zzother', [{ name: 'zz_other' }]);
  try {
    const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
    const called = await callTool(app, await openSession(app), 'zz_moved_tool');
    expect(called.isError).toBe(true);
    expect(called.text).toContain('moved to plugin "zzmoved"');
    expect(called.text).toContain('Soul-Brews-Studio/arra-zzmoved');
  } finally {
    fixture.cleanup();
  }
}));

test('with the plugin installed, /mcp runs the tool and shows no hint', () => withMoved(MOVED, async () => {
  const fixture = pluginFixture('zzmoved', [{ name: 'zz_moved_tool' }]);
  try {
    const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
    const called = await callTool(app, await openSession(app), 'zz_moved_tool', { who: 'here' });
    expect(called.isError).toBeUndefined();
    expect(JSON.parse(called.text)).toEqual({ hello: 'here' });
  } finally {
    fixture.cleanup();
  }
}));
