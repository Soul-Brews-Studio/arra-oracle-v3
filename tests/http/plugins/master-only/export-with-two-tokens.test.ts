// The export plugin asks core for the vector dump with the header its own caller sent. With a second token on the server that header is ORACLE_MCP_HTTP_TOKEN, which
// core's /api layer takes beside its own.
import { afterEach, expect, test } from 'bun:test';
import { wrapFetchChain } from '@/middleware/chain.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { MASTER, bearer } from './kit.ts';

const API = 'made-up-api-token', LAYERS = ['ARRA_API_TOKEN', 'ARRA_API_KEY'] as const;
const FORMATS = '/api/vector/export/formats', DUMP = '/api/vector/export?format=zz-none'; // no such format: 400 from the route itself, before any store is opened
const undo: Array<() => unknown> = [];
afterEach(() => { for (const step of undo.splice(0).reverse()) step(); });

async function start(layer: string, more: Record<string, string> = {}) {
  undo.push(setEnv({ ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ARRA_ADMIN_LOGINS: undefined, ORACLE_TENANT_TOKENS: undefined, ORACLE_TENANT_API_KEYS: undefined, ORACLE_PRIVATE_SPACES: undefined, ORACLE_MCP_HTTP_TOKEN: MASTER, [layer]: API, ...more }));
  const root = tempDir('zz-export-');
  pluginDir(root, 'export', { apiRoutes: [{ path: '/api/export/app', handler: 'app' }] }, `export const app = async (ctx) => {
    const res = await fetch(new URL('${FORMATS}', ctx.request.url), { headers: { authorization: ctx.request.headers.get('authorization') } });
    return { ok: true, body: { status: res.status, formats: ((await res.json()).formats ?? []).length } };
  };\n`);
  const app = createApp({ unifiedPlugins: await loadUnifiedPlugins({ dirs: [root] }) });
  const through = wrapFetchChain((request) => app.fetch(request));
  const ask = async (method: string, path: string, headers: Record<string, string> = {}) => (await through(new Request(`http://localhost${path.replace(/^\/api(?=\/)/, '/api/v1')}`, { method, headers }))).status;
  return { app, through, ask };
}

for (const layer of LAYERS) {
  test(`${layer} beside it: the owner's export gets the vector side`, async () => {
    const { through } = await start(layer);
    const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: through });
    undo.push(() => server.stop(true));
    const res = await fetch(`http://127.0.0.1:${server.port}/api/v1/export/app`, { headers: bearer(MASTER) });
    expect(await res.json()).toEqual({ status: 200, formats: expect.any(Number) });
    expect((await (await fetch(`http://127.0.0.1:${server.port}${FORMATS}`, { headers: bearer(MASTER) })).json() as { formats: unknown[] }).formats.length).toBeGreaterThan(3);
  });

  test(`${layer} beside it: core's own routes take it as well, and a path that is none stays none`, async () => {
    const { ask } = await start(layer);
    expect([await ask('GET', FORMATS, bearer(MASTER)), await ask('GET', DUMP, bearer(MASTER))]).toEqual([200, 400]);
    for (const path of ['/api/stats', '/api/menu/nav', '/api/tiers', '/api/settings/tools']) expect([path, await ask('GET', path, bearer(MASTER)), await ask('GET', path)]).toEqual([path, 200, 401]);
    expect([401, 404]).toContain(await ask('GET', '/api/vector/exports', bearer(MASTER)));
  });

  test(`${layer} beside it: nobody else gets in`, async () => {
    const { ask } = await start(layer, { ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_TENANT_API_KEYS: 'acme=made-up-key' });
    const login = { 'x-arra-peer-ip': '127.0.0.1', host: 'box.tailnet-name.ts.net:47778', 'x-forwarded-for': '100.64.0.7', 'tailscale-user-login': 'boss@acme.test', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' };
    const others: Array<Record<string, string>> = [{}, bearer('a-guess'), bearer(''), bearer('made-up-key'), { 'x-api-key': MASTER }, { authorization: MASTER }, { authorization: `Basic ${MASTER}` }, login];
    for (const headers of others) for (const path of [FORMATS, DUMP]) {
      const status = await ask('GET', path, headers);
      expect([headers, path, [401, 403].includes(status)]).toEqual([headers, path, true]); // 403: a token that is wrong
    }
  });
}

test('no ORACLE_MCP_HTTP_TOKEN set: an empty one opens nothing', async () => {
  const { ask } = await start('ARRA_API_TOKEN', { ORACLE_MCP_HTTP_TOKEN: ' ' });
  for (const headers of [{}, bearer(''), bearer(' '), bearer(MASTER)]) expect(await ask('GET', FORMATS, headers)).toBeOneOf([401, 403]);
  expect(await ask('GET', FORMATS, bearer(API))).toBe(200);
});

test('all three set: the token of one /api layer does not open the other here', async () => {
  const { ask } = await start('ARRA_API_TOKEN', { ARRA_API_KEY: 'made-up-key-of-its-own' });
  expect(await ask('GET', FORMATS, bearer(MASTER))).toBe(200);
  for (const token of [API, 'made-up-key-of-its-own']) expect([token, [401, 403].includes(await ask('GET', FORMATS, bearer(token)))]).toEqual([token, true]);
});
