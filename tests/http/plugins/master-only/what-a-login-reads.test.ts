// Which closed routes an admin login opens is a list of names: what is not on it, by any other spelling or mark, takes the master token.
import { afterEach, expect, test } from 'bun:test';
import { savePluginChoice } from '@/catalog/state.ts';
import { isMasterOnly, loginMayRead } from '@/plugins/master-only.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { NAME, offKit } from '../off/kit.ts';
import published from '@tests/build/published-plugins.json' with { type: 'json' };

const undo: Array<() => unknown> = [];
afterEach(async () => { for (const step of undo.splice(0).reverse()) await step(); });

test('of every published plugin, these and no more', () => {
  const open = published.flatMap((plugin) => plugin.apiRoutes.flatMap((route) => route.methods.filter((method) => isMasterOnly(plugin.name, method, route.path) && loginMayRead(plugin.name, method, route.path, '1.1.1')).map((method) => `${method} ${route.path}`)));
  expect(open.sort()).toEqual(['GET /api/indexer-daemon/jobs',
    'GET /api/memory/stats', 'GET /api/plugins/oracle-dig', 'GET /api/plugins/signal/status', 'GET /api/plugins/skills/file', 'GET /api/plugins/skills/get', 'GET /api/plugins/skills/list', 'GET /api/plugins/skills/search']);
});

test('a route on no list, a wider one, another method, and the plugin that runs commands: token only', () => {
  for (const path of ['/api/zz-new', '/api/plugins/signal/chat', '/api/fleet-log/search', '/api/fleet-log/thread/:key', '/api/indexer-daemon/events', '/api/lens/status', '/api/lens/sessions', '/api/lens/sessions/:id', '/api/lens/search', '/api/lens/export', '/api/lens*', '/api/lens/*', '/api/lens/:any', '/api/:any/sessions', '/api/lens/sessions/:id/run', '/api/plugins/skills/:what', '/api/plugins/skills/sources', '/api/plugins/indexer-daemon/server/*', '/api/plugins/signal/peers/:peer/tools', '/api/plugins/signal/chat/:id', '/api/export/stats', '/api/export/documents/:collection', '/api/export/progress']) {
    expect([path, isMasterOnly('zz-fork', 'GET', path, true), loginMayRead('zz-fork', 'GET', path)]).toEqual([path, true, false]);
  }
  for (const path of ['recall', 'search', 'fanout', 'tiers', 'morning-tape']) for (const plugin of ['memory-tiers', 'zz-fork']) { // they write as they read
    expect([path, isMasterOnly('memory-tiers', 'GET', `/api/memory/${path}`), loginMayRead(plugin, 'GET', `/api/memory/${path}`)]).toEqual([path, true, false]);
  }
  expect(loginMayRead('zz-fork', 'POST', '/api/plugins/signal/status')).toBe(false);
  expect(loginMayRead('arra', 'GET', '/api/plugins/signal/status')).toBe(false);
});

test('a plugin the login itself switched on gives it the reads, and nothing that acts', async () => {
  const tool = { name: 'oracle_skills', description: 'made up', inputSchema: { type: 'object' }, handler: 'hit' };
  const kit = await offKit({ mcpTools: [tool], apiRoutes: [
    { path: '/api/plugins/skills/list', methods: ['GET'], handler: 'hit' }, { path: '/api/plugins/skills/add', methods: ['POST'], handler: 'hit' },
    { path: '/api/plugins/skills/sources', methods: ['GET'], handler: 'hit' }, { path: '/api/zz-switch/marked', methods: ['GET'], handler: 'hit', masterOnly: true },
  ] });
  undo.push(() => kit.close(), setEnv({ ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_MCP_HTTP_TOKEN: 'made-up-master-token' }));
  savePluginChoice(NAME, { enabled: false });
  await kit.runtime.reload();
  const headers = { 'x-arra-peer-ip': '127.0.0.1', host: 'box.tailnet-name.ts.net:47778', 'x-forwarded-for': '100.64.0.7', 'tailscale-user-login': 'boss@acme.test', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio', 'content-type': 'application/json' };
  const ask = async (method: string, path: string, body?: string) => (await kit.ask(method, path, { headers, body })).status;
  expect(await ask('GET', '/api/plugins/skills/list')).toBe(404);
  expect(await ask('POST', `/api/plugins/catalog/${NAME}`, '{"enabled":true}')).toBe(200); // as today: the switch is core's
  expect(await ask('GET', '/api/plugins/skills/list')).toBe(200);
  const ran = kit.ran();
  for (const [method, path] of [['POST', '/api/plugins/skills/add'], ['GET', '/api/plugins/skills/sources'], ['GET', '/api/zz-switch/marked']] as const) {
    expect([path, await ask(method, path, method === 'POST' ? '{}' : undefined)]).toEqual([path, 403]);
  }
  expect(await ask('POST', '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'oracle_skills', arguments: {} } }))).toBe(401); // no tool at all by login
  expect(kit.ran()).toBe(ran);
});
