// host.indexing.list in a plugin core does not know, with an open route and an open tool: who names no space asks for the default one.
// Only the master token and what the plugin starts in its init are answered for every space.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { withCaller } from '@/mcp/caller.ts';
import { wrapFetchChain } from '@/middleware/chain.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { asOwner } from '@/plugins/standing.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { LOGIN, MASTER, bearer } from './kit.ts';

const QUEUE = `const list = async (host) => (await host.indexing.list()).map((job) => job.doc_id).join();
export const init = (ctx) => { globalThis.zzJobs = { now: list(ctx.host), timer: new Promise((done) => setTimeout(() => done(list(ctx.host)), 5)) }; };
export const jobs = async (ctx) => ({ ok: true, body: await list(ctx.host) });
export const lost = (ctx) => new Response((async function* () { yield await list(ctx.host); })());
`;
const world = globalThis as unknown as { zzJobs: { now: Promise<string>; timer: Promise<string> } };
const DEFAULT = 'n-default:entity:k,n-default', BLUE = 'n-blue', EVERY = `${BLUE},${DEFAULT}`;
let env: Awaited<ReturnType<typeof openSdkTestDb>>, undo = () => {};
let runtime: Awaited<ReturnType<typeof loadUnifiedPlugins>>, through: (request: Request) => Response | Promise<Response>;

beforeAll(async () => {
  env = await openSdkTestDb();
  undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_TENANT_TOKENS: 'blue=made-up-blue', ORACLE_TENANT_API_KEYS: undefined, ORACLE_PRIVATE_SPACES: undefined });
  const { sqlite } = env.dbMod;
  sqlite.exec("INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES ('blue', 'blue', 'active', 1, 1)");
  for (const space of ['default', 'blue']) sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES (?, ?, 'learning', 'x.md', '[]', 1, 1, 1)").run(`n-${space}`, space);
  ['n-default', 'n-default:entity:k', 'n-blue'].forEach((doc, i) => sqlite.prepare("INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at) VALUES (?, ?, 'm', 'c', 'pending', 0, ?)").run(`j${i}`, doc, i));
  const root = tempDir('zz-job-list-');
  pluginDir(root, 'zz-queue', { host: { needs: ['indexing'] }, lifecycle: { init: 'init' }, apiRoutes: ['jobs', 'lost'].map((name) => ({ path: `/api/zz-queue/${name}`, methods: ['GET'], handler: name })),
    mcpTools: [{ name: 'oracle_zz_jobs', description: 'made up', inputSchema: { type: 'object' }, handler: 'jobs', readOnly: true }] }, QUEUE);
  runtime = await loadUnifiedPlugins({ dirs: [root] });
  const app = createApp({ unifiedPlugins: runtime });
  through = wrapFetchChain((request) => app.fetch(request));
});
afterAll(async () => { await runtime?.stop(); undo(); env?.close(); });
const ask = async (headers: Record<string, string> = {}, name = 'jobs') => JSON.stringify(await (await through(new Request(`http://localhost/api/v1/zz-queue/${name}`, { headers }))).text()).replace(/[\\"]/g, '');

test('an open route: no space named is the default space, by the caller as by the header', async () => {
  expect(await ask()).toBe(DEFAULT);
  expect(await ask({ 'x-oracle-tenant': 'default' })).toBe(DEFAULT);
  expect(await ask({ 'x-oracle-tenant': 'blue', 'x-oracle-tenant-token': 'made-up-blue' })).toBe(BLUE);
  expect(await ask(bearer(MASTER))).toBe(EVERY);
  expect(await ask(LOGIN)).toBe(DEFAULT); // an admin login too
});

/** One message to the real /mcp route, through the whole chain. */
async function rpc(message: Record<string, unknown>, headers: Record<string, string>) {
  const res = await through(new Request('http://localhost/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26', ...bearer(MASTER), ...headers }, body: JSON.stringify({ jsonrpc: '2.0', ...message }) }));
  return { text: (await res.text()).replace(/[\\\\"]/g, ''), session: res.headers.get('mcp-session-id') ?? '' };
}

test('a tool over HTTP: a guest that names no space gets the default one, the master token every space', async () => {
  const guest = (extra: Record<string, unknown>) => withCaller({ authInfo: { clientId: 'member:ann@acme.test', extra } }, () => runtime.callMcpTool('oracle_zz_jobs'));
  expect(await asOwner(() => guest({ tenant: 'default' }))).toEqual({ ok: true, body: DEFAULT });
  for (const [headers, shown] of [[{}, EVERY], [{ 'x-oracle-tenant': 'default' }, DEFAULT]] as const) {
    const { session } = await rpc({ id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'zz', version: '1' } } }, headers);
    await rpc({ method: 'notifications/initialized' }, { ...headers, 'mcp-session-id': session });
    const { text } = await rpc({ id: 2, method: 'tools/call', params: { name: 'oracle_zz_jobs', arguments: {} } }, { ...headers, 'mcp-session-id': session });
    expect([shown, text.includes(DEFAULT), text.includes(BLUE)]).toEqual([shown, true, shown === EVERY]);
  }
});

test('a handler that lost its request is not answered for every space', async () => {
  expect(await ask({}, 'lost')).toBe(DEFAULT);
  expect([DEFAULT, BLUE]).toContain(await ask({ 'x-oracle-tenant': 'blue', 'x-oracle-tenant-token': 'made-up-blue' }, 'lost'));
});

test('what the plugin starts in its init, and a timer from there: every space, also when a request switched it on', async () => {
  await wrapFetchChain(async () => { await runtime.init(); return new Response('{}'); })(new Request('http://localhost/api/v1/zz', { method: 'POST', headers: { 'x-oracle-tenant': 'default' } }));
  expect([await world.zzJobs.now, await world.zzJobs.timer]).toEqual([EVERY, EVERY]);
});
