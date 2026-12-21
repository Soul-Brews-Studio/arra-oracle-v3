// The server's own token behaves as before next to member tokens: it lists and runs write tools, whatever members exist.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { mcpApp, openSession, listNames, callTool, proxyEnv } from '@tests/mcp/support/mcp-http.ts';
import { pluginFixture } from '@tests/mcp/support/remote-plugins.ts';
import { mintFor, resetConnectTables } from '@tests/connect/kit';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); resetConnectTables(); });
afterEach(() => restore());

test('master token: write tools are listed and run; a read member in the same app sees fewer tools', async () => {
  const fixture = pluginFixture('zzmember', [{ name: 'zz_member_write', readOnly: false }]);
  try {
    const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
    await mintFor('ann@acme.test');
    const session = await openSession(app);
    const names = await listNames(app, session);
    expect(names).toContain('zz_member_write');
    expect(names).toContain('oracle_learn');
    const ran = await callTool(app, session, 'zz_member_write', { who: 'master' });
    expect(JSON.parse(ran.text)).toEqual({ hello: 'master' });
    const member = await mintFor('bob@acme.test');
    expect((await listNames(app, await openSession(app, member), member)).length).toBeLessThan(names.length);
  } finally { fixture.cleanup(); }
});
