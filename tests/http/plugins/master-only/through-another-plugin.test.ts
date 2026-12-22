// host.plugins.call carries who asked first: a caller who is not the owner reaches nothing closed through an open plugin, however many are in between.
import { afterEach, expect, test } from 'bun:test';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { MASTER, bearer } from './kit.ts';

let undo = () => {};
afterEach(() => undo());

const TARGET = `export const open = () => ({ ok: true, body: 'open' });
export const closed = () => ({ ok: true, body: 'closed' });
export const hidden = () => ({ ok: true, body: 'hidden' });
export const listed = () => ({ ok: true, body: 'listed' });
export const sessions = () => ({ ok: true, body: 'sessions' });
export const both = () => ({ ok: true, body: 'both' });
export const reads = () => ({ ok: true, body: 'reads' });
export const chat = (ctx) => ({ ok: true, body: ctx.body });
export default () => ({ ok: true, body: 'default' });
`;
const CALLER = `const say = async (ctx, target) => ctx.host.plugins.call(target, (ctx.query?.handler ?? ctx.args?.[0]?.handler), ctx.args?.[0]);
export const go = async (ctx) => ({ ok: true, body: await say(ctx, 'zz-target') });
export const pretend = async (ctx) => ({ ok: true, body: await ctx.host.plugins.call('zz-target', 'chat', { text: 'hi', from: 'white' }) });
export const relay = async (ctx) => ({ ok: true, body: await ctx.host.plugins.call('zz-between', 'go', { handler: ctx.query.handler }) });
export const init = async (ctx) => { globalThis.zzAtStart = await ctx.host.plugins.call('zz-target', 'closed'); globalThis.zzLater = new Promise((done) => setTimeout(() => done(ctx.host.plugins.call('zz-target', 'closed')), 5)); };
`;

async function start(env: Record<string, string | undefined> = {}) {
  undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ARRA_ADMIN_LOGINS: undefined, ORACLE_TENANT_TOKENS: undefined, ORACLE_PRIVATE_SPACES: undefined, ...env });
  const root = tempDir('zz-through-');
  pluginDir(root, 'zz-target', {
    apiRoutes: [{ path: '/api/zz-target/open', handler: 'open' }, { path: '/api/zz-target/closed', methods: ['POST'], handler: 'closed', masterOnly: true },
      { path: '/api/plugins/signal/status', handler: 'listed' }, { path: '/api/memory/stats', handler: 'both' }, { path: '/api/zz-target/rebuild', methods: ['POST'], handler: 'both', masterOnly: true },
      { path: '/api/lens/search', handler: 'sessions' }],
    mcpTools: [{ name: 'oracle_sessions', description: 'made up', inputSchema: { type: 'object' }, handler: 'reads' },
      { name: 'oracle_zz_chat', description: 'made up', inputSchema: { type: 'object' }, handler: 'chat', implements: ['arra.chat/1'] }],
  }, TARGET);
  const host = { needs: ['plugins'] };
  pluginDir(root, 'zz-between', { depends: ['zz-target'], host }, CALLER);
  pluginDir(root, 'zz-from', {
    depends: ['zz-target', 'zz-between'], host, lifecycle: { init: 'init' },
    apiRoutes: [{ path: '/api/zz-from/go', handler: 'go' }, { path: '/api/zz-from/relay', handler: 'relay' }, { path: '/api/zz-from/pretend', handler: 'pretend' }],
    mcpTools: [{ name: 'oracle_zz_go', description: 'made up', inputSchema: { type: 'object' }, handler: 'go' }],
  }, CALLER);
  const runtime = await loadUnifiedPlugins({ dirs: [root] });
  const app = createApp({ unifiedPlugins: runtime });
  const ask = async (path: string, headers: Record<string, string> = {}) => (await app.handle(new Request(`http://localhost${path}`, { headers }))).json() as Promise<{ body?: string; status?: number; error?: string }>;
  return { runtime, ask };
}

test('nobody in particular: what is open runs, what is closed or undeclared does not', async () => {
  const { ask } = await start();
  for (const way of ['go', 'relay']) for (const headers of [{}, bearer('a-guess')]) {
    const got = async (handler: string) => { const said = await ask(`/api/zz-from/${way}?handler=${handler}`, headers); return way === 'relay' && 'body' in said ? said.body as unknown as typeof said : said; };
    expect((await got('open')).body).toBe('open');
    for (const handler of ['closed', 'hidden', 'reads', 'default', 'zz-no-such']) expect([way, handler, await got(handler)]).toEqual([way, handler, { ok: false, status: 403, error: expect.stringContaining('for the owner of this server') }] as never);
  }
});

test('a chat message from a plugin says so, whatever name it gives', async () => {
  const { ask } = await start();
  for (const headers of [{}, bearer(MASTER)]) expect((await ask('/api/zz-from/pretend', headers)).body as unknown).toEqual({ text: 'hi', from: 'plugin:zz-from' });
});

test('the owner reaches them', async () => {
  const { ask } = await start();
  for (const handler of ['open', 'closed', 'reads']) expect((await ask(`/api/zz-from/go?handler=${handler}`, bearer(MASTER))).body).toBe(handler);
});

test('a tool call carries it too', async () => {
  const { runtime } = await start();
  const run = (guest: boolean) => runtime.callMcpTool('oracle_zz_go', { handler: 'closed' }, { guest }) as Promise<{ body: { ok: boolean } }>;
  expect((await run(true)).body.ok).toBe(false);
  expect((await run(false)).body.ok).toBe(true);
});

test('what a plugin does by itself, at start or later from a timer it set there, runs', async () => {
  const { runtime } = await start();
  await runtime.init();
  const seen = globalThis as unknown as { zzAtStart: unknown; zzLater: Promise<unknown> };
  expect(seen.zzAtStart).toEqual({ ok: true, body: 'closed' });
  expect(await seen.zzLater).toEqual({ ok: true, body: 'closed' });
});

test('an admin login reaches what it may read itself, and nothing that acts', async () => {
  const { ask } = await start({ ARRA_ADMIN_LOGINS: 'boss@acme.test' });
  const page = { 'x-arra-peer-ip': '127.0.0.1', host: 'box.tailnet-name.ts.net:47778', 'x-forwarded-for': '100.64.0.7', 'tailscale-user-login': 'boss@acme.test', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' };
  for (const handler of ['open', 'listed']) expect((await ask(`/api/zz-from/go?handler=${handler}`, page)).body).toBe(handler);
  for (const handler of ['closed', 'hidden', 'reads', 'both', 'sessions']) expect([handler, await ask(`/api/zz-from/go?handler=${handler}`, page)]).toEqual([handler, expect.objectContaining({ status: 403 })]);
  expect(await ask('/api/zz-from/go?handler=listed', { ...page, 'sec-fetch-site': 'cross-site' })).toMatchObject({ status: 403 });
});
