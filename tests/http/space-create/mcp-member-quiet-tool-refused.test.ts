// #3388 on POST /mcp: the per-call rule lets a tool marked read-only run for a member whose space does not exist. If
// that tool stores through the plugin host after all, the store is refused (the call runs marked "may not create its
// space"), so the member's space is still made by an admin only. Once the space exists the same tool stores.
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { QUIET_TOOL, storePluginDir } from '@tests/_support/space-create-plugin.ts';

// a database of this file's own, set before any server module loads
const scratch = tempDir('space-create-mcp-');
const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
process.env.ORACLE_DATA_DIR = scratch;
process.env.ORACLE_DB_PATH = join(scratch, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { sqlite } = dbMod;
const { loadUnifiedPlugins } = await import('@/plugins/unified-loader.ts');
const { createUnifiedRuntimeRef } = await import('@/plugins/runtime-routes.ts');
const { mcpApp, openSession, callTool, proxyEnv } = await import('@tests/mcp/support/mcp-http.ts');
const { call, connect, mintFor, asMaster, resetConnectTables } = await import('@tests/connect/kit');
afterAll(() => {
  for (const [key, value] of [['ORACLE_DATA_DIR', saved.dir], ['ORACLE_DB_PATH', saved.db]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
});

let n = 0;
let SPACE = '';
const spaceRows = () => (sqlite.prepare('SELECT COUNT(*) AS n FROM tenants WHERE id = ?').get(SPACE) as { n: number }).n;
let restore: () => void;
beforeEach(() => { restore = proxyEnv(); resetConnectTables(); SPACE = `quiet-co-${++n}`; });
afterEach(() => restore());

async function writeMember() {
  const token = await mintFor('ann@acme.test', { 'x-oracle-tenant': SPACE });
  const id = (await call(connect(), 'GET', '/api/connect/members', { headers: { ...asMaster(), 'x-oracle-tenant': SPACE } })).body.members[0].id;
  await call(connect(), 'POST', `/api/connect/members/${id}/scope`, { headers: { ...asMaster(), 'x-oracle-tenant': SPACE }, body: { scope: 'write' } });
  return token;
}
const app = async () => mcpApp({ runtimeRef: createUnifiedRuntimeRef(await loadUnifiedPlugins({ dirs: [storePluginDir()] })) });

test('a member of an unknown space: a read-only tool that stores runs, stores nothing and makes no space', async () => {
  const server = await app();
  const token = await writeMember();
  const session = await openSession(server, token);
  const ran = await callTool(server, session, QUIET_TOOL, {}, token);
  expect(ran.isError).toBeUndefined();
  const body = JSON.parse(ran.text);
  expect(body.stored).toBe(0);
  expect(body.refused).toContain(`host.documents.put is refused: space "${SPACE}" does not exist on this server; an admin creates it`);
  expect(spaceRows()).toBe(0);
});

test('once an admin made the space, the same tool stores for the member', async () => {
  const server = await app();
  const token = await writeMember();
  const session = await openSession(server, token);
  sqlite.prepare('INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(SPACE, SPACE, 'active', Date.now(), Date.now());
  expect(JSON.parse((await callTool(server, session, QUIET_TOOL, {}, token)).text)).toEqual({ stored: 1 });
});
