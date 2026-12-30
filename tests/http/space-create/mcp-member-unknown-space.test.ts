// #3388 on POST /mcp: a member token is pinned to its space whatever header it sends, so the fetch gate cannot decide for
// it. A member (never an admin) whose space this server does not know reads, and is refused every tool that writes, so
// its first note cannot create the space. Once an admin made the space, the same session writes.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { sqlite } from '@/db/index.ts';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { mcpApp, openSession, callTool, proxyEnv } from '@tests/mcp/support/mcp-http.ts';
import { pluginFixture } from '@tests/mcp/support/remote-plugins.ts';
import { call, connect, mintFor, asMaster, resetConnectTables } from '@tests/connect/kit';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); resetConnectTables(); sqlite.prepare("DELETE FROM tenants WHERE id = 'ghost-co'").run(); });
afterEach(() => restore());
const tools = [{ name: 'zz_space_read', readOnly: true }, { name: 'zz_space_write', readOnly: false }];

async function writeMember(space: string) {
  const token = await mintFor('ann@acme.test', { 'x-oracle-tenant': space });
  const id = (await call(connect(), 'GET', '/api/connect/members', { headers: { ...asMaster(), 'x-oracle-tenant': space } })).body.members[0].id;
  await call(connect(), 'POST', `/api/connect/members/${id}/scope`, { headers: { ...asMaster(), 'x-oracle-tenant': space }, body: { scope: 'write' } });
  return token;
}

test('a write-scope member of an unknown space: POST /mcp tools/call of a write tool is refused, a read tool runs', async () => {
  const fixture = pluginFixture('zzspace', tools);
  try {
    const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
    const token = await writeMember('ghost-co');
    const session = await openSession(app, token);
    for (const name of ['zz_space_write', 'oracle_learn']) {
      const refused = await callTool(app, session, name, { who: 'ann', pattern: 'a first note' }, token);
      expect([name, refused.isError]).toEqual([name, true]);
      expect(refused.text).toContain('space "ghost-co" does not exist on this server; an admin creates it');
    }
    expect((await callTool(app, session, 'zz_space_read', { who: 'ann' }, token)).isError).toBeUndefined();
    expect((sqlite.prepare("SELECT COUNT(*) AS n FROM tenants WHERE id = 'ghost-co'").get() as { n: number }).n).toBe(0);
  } finally { fixture.cleanup(); }
});

test('once the space exists, the same member writes', async () => {
  const fixture = pluginFixture('zzspace', tools);
  try {
    const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
    const token = await writeMember('ghost-co');
    const session = await openSession(app, token);
    sqlite.prepare('INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('ghost-co', 'ghost-co', 'active', Date.now(), Date.now());
    const ran = await callTool(app, session, 'zz_space_write', { who: 'ann' }, token);
    expect(ran.isError).toBeUndefined();
    expect(JSON.parse(ran.text)).toEqual({ hello: 'ann' });
  } finally { fixture.cleanup(); sqlite.prepare("DELETE FROM tenants WHERE id = 'ghost-co'").run(); }
});

test('a write-scope member of the default space writes as before', async () => {
  const fixture = pluginFixture('zzspace', tools);
  try {
    const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
    const token = await writeMember('default');
    const session = await openSession(app, token);
    expect((await callTool(app, session, 'zz_space_write', { who: 'ann' }, token)).isError).toBeUndefined();
  } finally { fixture.cleanup(); }
});
