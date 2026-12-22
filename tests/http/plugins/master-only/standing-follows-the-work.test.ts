// A plugin keeps the host of its init, and what it subscribed to there runs in whatever request emits: the caller of that request counts, not the init.
import { afterEach, expect, test } from 'bun:test';
import { withCaller } from '@/mcp/caller.ts';
import { wrapFetchChain } from '@/middleware/chain.ts';
import { asOwner } from '@/plugins/standing.ts';
import { emitCoreEvent } from '@/plugins/sdk/events.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { MASTER, bearer } from './kit.ts';

let close = async () => {};
afterEach(() => close());

const KEEPS = `let kept;
const closed = () => kept.plugins.call('zz-target', 'closed');
export const init = (ctx) => { kept = ctx.host; kept.events.on('core:document-learned', async () => { globalThis.zzHeard = await closed(); }); globalThis.zzTimer = new Promise((done) => setTimeout(() => done(closed()), 5)); };
export const destroy = async () => { globalThis.zzBye = await closed(); };
export const go = async () => ({ ok: true, body: await closed() });
export const stream = () => new Response((async function* () { yield JSON.stringify(await closed()); })());
export const aborted = async () => ({ ok: true, body: await new Promise((done) => AbortSignal.timeout(5).addEventListener('abort', () => done(closed()))) });
export const later = async () => ({ ok: true, body: await new Promise((done) => setTimeout(() => done(closed()), 5)) });
`;
const world = globalThis as unknown as { zzHeard: unknown; zzTimer: Promise<unknown>; zzBye: unknown };
const REFUSED = expect.objectContaining({ ok: false, status: 403 });
const DONE = { ok: true, body: 'closed' };

async function start() {
  world.zzHeard = world.zzBye = world.zzTimer = undefined as never;
  const undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ARRA_ADMIN_LOGINS: undefined, ORACLE_TENANT_TOKENS: undefined, ORACLE_PRIVATE_SPACES: undefined });
  const root = tempDir('zz-standing-');
  pluginDir(root, 'zz-target', { apiRoutes: [{ path: '/api/zz-target/closed', methods: ['POST'], handler: 'closed', masterOnly: true }] }, "export const closed = () => ({ ok: true, body: 'closed' });\n");
  pluginDir(root, 'zz-keeps', { depends: ['zz-target'], host: { needs: ['plugins', 'events'] }, lifecycle: { init: 'init', destroy: 'destroy' }, apiRoutes: [{ path: '/api/zz-keeps/go', handler: 'go' }, { path: '/api/zz-keeps/later', handler: 'later' }, { path: '/api/zz-keeps/stream', handler: 'stream' }, { path: '/api/zz-keeps/aborted', handler: 'aborted' }],
    mcpTools: [{ name: 'oracle_zz_keeps', description: 'made up', inputSchema: { type: 'object' }, handler: 'later' }] }, KEEPS);
  const runtime = await loadUnifiedPlugins({ dirs: [root] });
  close = async () => { await runtime.stop(); undo(); };
  const app = createApp({ unifiedPlugins: runtime });
  const ask = async (path: string, headers: Record<string, string> = {}) => (await app.handle(new Request(`http://localhost${path}`, { headers }))).json();
  return { runtime, ask };
}
/** A core route that tells the plugins about a new note, as POST /api/learn does. */
const learnBy = (headers: Record<string, string>) => wrapFetchChain(async () => { await emitCoreEvent('core:document-learned', { id: 'zz' }); return new Response('{}'); })(new Request('http://localhost/api/v1/learn', { method: 'POST', headers }));

test('the host of init, used in a request, now or from a timer it starts', async () => {
  const { runtime, ask } = await start();
  await runtime.init();
  for (const path of ['/api/zz-keeps/go', '/api/zz-keeps/later']) {
    expect([path, await ask(path)]).toEqual([path, REFUSED]);
    expect([path, await ask(path, bearer(MASTER))]).toEqual([path, DONE]);
  }
});

test('a listener from init, in the request that emits: over HTTP and for a member on /mcp', async () => {
  const { runtime } = await start();
  await runtime.init();
  await learnBy({});
  expect(world.zzHeard).toEqual(REFUSED);
  await learnBy(bearer(MASTER));
  expect(world.zzHeard).toEqual(DONE);
  await withCaller({ authInfo: { clientId: 'member:ann@acme.test', extra: { tenant: 'acme' } } }, () => emitCoreEvent('core:document-learned', { id: 'zz' }));
  expect(world.zzHeard).toEqual(REFUSED);
  await asOwner(() => emitCoreEvent('core:document-learned', { id: 'zz' })); // the server's own work, which says so
  expect(world.zzHeard).toEqual(DONE);
  await emitCoreEvent('core:document-learned', { id: 'zz' }); // nobody knows whose
  expect(world.zzHeard).toEqual(REFUSED);
});

test('where the runtime forgets who asked, it is nobody, not the owner', async () => {
  const { runtime, ask } = await start();
  await runtime.init();
  for (const path of ['/api/zz-keeps/stream', '/api/zz-keeps/aborted']) expect([path, await ask(path)]).toEqual([path, REFUSED]);
});

test('a tool over stdio is the owner\'s call', async () => {
  const { runtime } = await start();
  await runtime.init();
  expect(await withCaller(undefined, () => runtime.callMcpTool('oracle_zz_keeps'))).toEqual({ ok: true, body: DONE });
});

test('init and the timer it sets run as the owner, also when a request switched the plugin on', async () => {
  const { runtime } = await start();
  await wrapFetchChain(async () => { await runtime.init(); return new Response('{}'); })(new Request('http://localhost/api/v1/zz', { method: 'POST' }));
  expect(await world.zzTimer).toEqual(DONE);
});

test('destroy runs as the owner, also when a request switched the plugin off', async () => {
  const { runtime } = await start();
  await runtime.init();
  await wrapFetchChain(async () => { await runtime.stop(); return new Response('{}'); })(new Request('http://localhost/api/v1/zz', { method: 'POST' }));
  expect(world.zzBye).toEqual(DONE);
});
