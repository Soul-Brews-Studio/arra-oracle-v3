// Scope "read" (the default) reaches read-only tools only: a write tool is refused with a clear error, a core one and a plugin one,
// and an unclassified plugin tool counts as a write. Scope "write" runs them. The list hides what the token cannot run.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { mcpApp, openSession, listNames, callTool, proxyEnv } from '@tests/mcp/support/mcp-http.ts';
import { pluginFixture } from '@tests/mcp/support/remote-plugins.ts';
import { call, connect, mintFor, asMaster, resetConnectTables } from '@tests/connect/kit';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); resetConnectTables(); });
afterEach(() => restore());
const tools = [{ name: 'zz_member_read', readOnly: true }, { name: 'zz_member_write', readOnly: false }, { name: 'zz_member_unmarked' }];

test('a read token runs the read tool and is refused the write tools', async () => {
  const fixture = pluginFixture('zzmember', tools);
  try {
    const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
    const token = await mintFor('ann@acme.test');
    const session = await openSession(app, token);
    expect((await callTool(app, session, 'zz_member_read', { who: 'ann' }, token)).isError).toBeUndefined();
    for (const name of ['zz_member_write', 'zz_member_unmarked', 'oracle_learn']) {
      const refused = await callTool(app, session, name, {}, token);
      expect(refused.isError).toBe(true);
      expect(refused.text).toContain('your token is read-only');
      expect(refused.text).toContain(name);
    }
    const names = await listNames(app, session, token);
    expect(names).toContain('zz_member_read');
    expect(names).toContain('oracle_search');
    for (const hidden of ['zz_member_write', 'zz_member_unmarked', 'oracle_learn']) expect(names).not.toContain(hidden);
  } finally { fixture.cleanup(); }
});

test('after an admin switches the token to write, the same session runs the write tool', async () => {
  const fixture = pluginFixture('zzmember', tools);
  try {
    const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
    const token = await mintFor('ann@acme.test');
    const session = await openSession(app, token);
    const id = (await call(connect(), 'GET', '/api/connect/members', { headers: asMaster() })).body.members[0].id;
    await call(connect(), 'POST', `/api/connect/members/${id}/scope`, { headers: asMaster(), body: { scope: 'write' } });
    const ran = await callTool(app, session, 'zz_member_write', { who: 'ann' }, token);
    expect(ran.isError).toBeUndefined();
    expect(JSON.parse(ran.text)).toEqual({ hello: 'ann' });
    expect(await listNames(app, session, token)).toContain('zz_member_write');
  } finally { fixture.cleanup(); }
});
