/**
 * Every route (a GET too), plugin server and tool of the published plugins has been judged: closed, or named as open with the reason in
 * src/plugins/open-routes.ts. published-plugins.json is a copy of names, routes and tools from their manifests; when a plugin publishes a
 * new one it is closed until somebody decided, and copying it there shows it in the list below.
 */
import { expect, test } from 'bun:test';
import { MOVED } from '@/catalog/moved.ts';
import { isSessionTool } from '@/mcp/session-files-policy.ts';
import { closedAnyway, closedByOmission, isMasterOnly, isMasterOnlyHandler, isMasterOnlyTool, leftOpenSilently } from '@/plugins/master-only.ts';
import { isPublished, openWays } from '@/plugins/open-routes.ts';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';
import published from './published-plugins.json' with { type: 'json' };

type Raw = Partial<Omit<typeof published[number], 'server'>> & { name: string; server?: unknown };
const manifestOf = ({ name, server, apiRoutes = [], mcpTools = [], proxy = [] }: Raw) => normalizeUnifiedPluginManifest({
  name, version: '1.0.0', entry: './index.ts', apiRoutes: apiRoutes as never, proxy,
  ...(server ? { server: { command: 'bun', args: ['server.ts'] } } : {}), ...(name.startsWith('arra-vector-') ? { provides: ['vector'] } : {}),
  mcpTools: mcpTools.map((tool) => ({ ...tool, description: 'copy', inputSchema: { type: 'object' } })),
});
const waysOf = (manifest: ReturnType<typeof manifestOf>) => {
  const serverPath = `/api/plugins/${manifest.name}/server/*`;
  return [
    ...manifest.apiRoutes.flatMap((route) => route.methods!.map((method) => ({ way: `${method} ${route.path}`, closed: isMasterOnly(manifest.name, method, route.path) }))),
    ...(manifest.server ? ['GET', 'POST', 'DELETE'].map((method) => ({ way: `ANY ${serverPath}`, closed: isMasterOnly(manifest.name, method, serverPath) })) : []),
    ...manifest.mcpTools.map((tool) => ({ way: tool.name, closed: isMasterOnlyTool(manifest, tool) || isSessionTool(tool.name) })),
  ].map((entry) => ({ plugin: manifest.name, ...entry }));
};
const ways = published.flatMap((plugin) => waysOf(manifestOf(plugin)));
const key = ({ plugin, way }: { plugin: string; way: string }) => `${plugin}: ${way}`;

test('everything published is closed, or open by a line that says why', () => {
  const open = new Set(openWays().map(key));
  expect(ways.filter((entry) => entry.closed === open.has(key(entry))).map(key)).toEqual([]);
  expect([...open].filter((line) => !ways.some((entry) => key(entry) === line))).toEqual([]);
  expect(openWays().filter(({ why }) => why.length < 15)).toEqual([]);
});

test('these are the closed ones', () => {
  expect([...new Set(ways.filter(({ closed }) => closed).map(({ way }) => way))].sort()).toEqual([
    'ANY /api/plugins/arra-vector-chroma/server/*', 'ANY /api/plugins/arra-vector-cloudflare/server/*', 'ANY /api/plugins/arra-vector-qdrant/server/*',
    'GET /api/export/:id', 'GET /api/export/:id/download', 'GET /api/export/app', 'GET /api/export/app/collections', 'GET /api/export/app/download/:jobId', 'GET /api/export/collections',
    'GET /api/export/documents/:collection', 'GET /api/export/history', 'GET /api/export/history/:jobId/download', 'GET /api/export/oracle-v2/collections', 'GET /api/export/progress', 'GET /api/export/progress/:jobId', 'GET /api/export/stats',
    'GET /api/fleet-log/search', 'GET /api/fleet-log/thread/:key', 'GET /api/indexer-daemon/events', 'GET /api/indexer-daemon/jobs',
    'GET /api/lens/search', 'GET /api/lens/sessions', 'GET /api/lens/sessions/:id', 'GET /api/lens/status',
    'GET /api/memory/fanout', 'GET /api/memory/morning-tape', 'GET /api/memory/recall', 'GET /api/memory/search', 'GET /api/memory/stats', 'GET /api/memory/tiers',
    'GET /api/plugins/arra-vector-chroma/status', 'GET /api/plugins/arra-vector-cloudflare/status', 'GET /api/plugins/arra-vector-qdrant/status', 'GET /api/plugins/arra-vector-turbovec/status',
    'GET /api/plugins/oracle-dig', 'GET /api/plugins/relic/status', 'GET /api/plugins/signal/chat', 'GET /api/plugins/signal/peers/:peer/tools', 'GET /api/plugins/signal/status',
    'GET /api/plugins/skills/file', 'GET /api/plugins/skills/get', 'GET /api/plugins/skills/list', 'GET /api/plugins/skills/search', 'GET /api/plugins/skills/sources', 'GET /api/watcher/status',
    'POST /api/ask', 'POST /api/export', 'POST /api/export/app/run', 'POST /api/export/batch', 'POST /api/export/import', 'POST /api/export/run', 'POST /api/export/test-connection',
    'POST /api/indexer-daemon/drain', 'POST /api/indexer-daemon/index',
    'POST /api/plugins/oracle-dig', 'POST /api/plugins/relic/adopt', 'POST /api/plugins/relic/memory/sync', 'POST /api/plugins/relic/sessions/sync',
    'POST /api/plugins/signal/chat/send', 'POST /api/plugins/signal/fed', 'POST /api/plugins/signal/pair', 'POST /api/plugins/signal/unpair',
    'POST /api/plugins/skills/add', 'POST /api/plugins/skills/remove', 'POST /api/plugins/skills/sources', 'POST /api/watcher/start', 'POST /api/watcher/stop',
    'oracle_ask', 'oracle_chat_send', 'oracle_fed_call', 'oracle_pair', 'oracle_peer_call', 'oracle_peer_tools', 'oracle_relic',
    'oracle_session_get', 'oracle_session_list', 'oracle_session_search', 'oracle_sessions', 'oracle_signal_status', 'oracle_skills', 'oracle_unpair',
  ]);
});

const NEW = { server: true, apiRoutes: [{ path: '/api/zz-new/:id', methods: ['GET', 'POST'], handler: 'zz' }], mcpTools: [{ name: 'oracle_zz_new', handler: 'zzTool', readOnly: true }] };
test('what a published plugin declares next is closed until a line opens it', () => {
  for (const { name } of published) {
    const server = openWays().some(({ way }) => way === `ANY /api/plugins/${name}/server/*`) ? undefined : true;
    expect(waysOf(manifestOf({ name, ...NEW, server })).filter(({ closed }) => !closed)).toEqual([]);
  }
});

test('core knows the name of every plugin we publish, also one that opens nothing', () => {
  for (const name of [...published.map((plugin) => plugin.name), ...Object.keys(MOVED), 'arra']) expect([name, isPublished(name)]).toEqual([name, true]);
  expect(published.map((plugin) => closedByOmission(manifestOf(plugin))).filter(Boolean)).toEqual([]);
});

test('a published plugin with no line at all is closed, and the log says so', () => {
  const manifest = manifestOf({ name: 'views', ...NEW });
  expect(waysOf(manifest).filter(({ closed }) => !closed)).toEqual([]);
  expect(closedByOmission(manifest)).toContain('views: closed to everybody but the owner of this server, since this version of arra does not know them: GET /api/zz-new/:id, POST /api/zz-new/:id, ANY /api/plugins/views/server/*, oracle_zz_new.');
  expect(closedByOmission({ ...manifest, name: 'zz-other' })).toBeUndefined();
});

test('a route that says it is open and is closed by a list here is in the log', () => {
  const manifest = manifestOf({ name: 'zz-other', apiRoutes: [{ path: '/api/:x', methods: ['GET'], handler: 'a', masterOnly: false }, { path: '/api/zz-fine', methods: ['GET'], handler: 'b', masterOnly: false }] as never,
    proxy: [{ path: '/api/lens', targetEnv: 'ZZ', masterOnly: false }] as never,
    mcpTools: ['oracle_ask', 'oracle_sessions', 'oracle_zz_fine'].map((tool) => ({ name: tool, handler: tool, masterOnly: false })) as never });
  expect(published.map((plugin) => closedAnyway(manifestOf(plugin))).filter(Boolean)).toEqual([]);
  expect(closedAnyway(manifest)).toContain('zz-other: closed to everybody but the owner of this server although plugin.json says "masterOnly": false: GET /api/:x, ANY /api/lens*, oracle_ask, oracle_sessions.');
  expect(closedAnyway(manifestOf({ name: 'zz-other', apiRoutes: [{ path: '/api/zz-fine', methods: ['GET'], handler: 'b', masterOnly: false }] as never }))).toBeUndefined();
});

test('a function of a published plugin that no route or tool names is not for another plugin to call', () => {
  expect(isMasterOnlyHandler(manifestOf({ name: 'views' }), 'zzHelper')).toBe(true);
  expect(isMasterOnlyHandler(manifestOf({ name: 'feed', apiRoutes: [{ path: '/api/feed/', methods: ['GET'], handler: 'list' }] as never }), 'list')).toBe(false);
  expect(isMasterOnlyHandler(manifestOf({ name: 'zz-other' }), 'zzHelper')).toBe(false);
});

test('a tool that is closed on purpose is not in the log as one a newer arra may open', () => {
  expect(closedByOmission(manifestOf({ name: 'arra', mcpTools: [{ name: 'oracle_arra_read', handler: 'zz', readOnly: true }] as never }))).toBeUndefined();
});

test('a copy under another name: every closed route and tool stays closed, by its path, its name or the handler it shares', () => {
  const copies = published.filter(({ name }) => name !== 'arra').flatMap((plugin) => waysOf(manifestOf({ ...plugin, name: `zz-${plugin.name}` })));
  const closed = ways.filter((entry) => entry.closed && !entry.way.endsWith('/server/*')).map(({ way }) => way); // a server has the plugin's own name in its path: docs/admin-trust.md
  expect(copies.filter((entry) => !entry.closed && closed.includes(entry.way)).map(key)).toEqual([]);
  expect(closed.length).toBeGreaterThan(60);
});

test('a plugin core does not know follows its own manifest, and the log names what it left unsaid', () => {
  const manifest = manifestOf({ name: 'zz-other', ...NEW });
  expect(waysOf(manifest).filter(({ closed }) => closed)).toEqual([]);
  expect(leftOpenSilently(manifest)).toContain('zz-other: open to whoever reaches this server, since plugin.json does not say who may call them: GET /api/zz-new/:id, POST /api/zz-new/:id, ANY /api/plugins/zz-other/server/*.');
  for (const masterOnly of [true, false]) {
    expect(leftOpenSilently({ ...manifest, apiRoutes: manifest.apiRoutes.map((route) => ({ ...route, masterOnly })), server: { ...manifest.server!, masterOnly } })).toBeUndefined();
  }
  expect(published.filter((plugin) => leftOpenSilently(manifestOf(plugin))).map(({ name }) => name)).toEqual([]);
});
