// The real server app with made-up plugins that stand for the closed ones, and the shipped `arra` plugin itself.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wrapFetchChain } from '@/middleware/chain.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

export const MASTER = 'made-up-master-token';
const ENTRY = `import { appendFileSync } from 'node:fs';
export function hit(ctx) { appendFileSync(process.env.ZZ_CALLS, '.'); return { ok: true, body: { plugin: ctx.plugin } }; }
`;
const NONE = { ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ORACLE_MCP_HTTP_TOKEN: undefined, ARRA_ADMIN_LOGINS: undefined, ORACLE_TENANT_TOKENS: undefined, ORACLE_TENANT_API_KEYS: undefined, ORACLE_PRIVATE_SPACES: undefined };

/** Closed because core's list says so, or because the manifest does. */
export const CLOSED: Array<[method: string, path: string]> = [
  ['POST', '/api/plugins/oracle-dig'], ['GET', '/api/plugins/oracle-dig'], ['GET', '/api/elsewhere'],
  ['GET', '/api/lens/sessions/abc'], ['GET', '/api/plugins/arra'], ['POST', '/api/plugins/arra'],
  ['POST', '/api/zz-run/now'], ['GET', '/api/zz-run/via/x'], ['GET', '/api/plugins/zz-run/server/x'], ['GET', '/api/plugins/zz-run/server/health'],
];
/** Writes core's list closes by their path, whichever plugin declares them. */
export const LISTED: Array<[method: string, path: string]> = ['/api/ask', '/api/export', '/api/export/run', '/api/export/app/run', '/api/export/batch', '/api/export/import', '/api/export/test-connection', '/api/plugins/skills/add', '/api/plugins/skills/remove',
  '/api/plugins/skills/sources', '/api/indexer-daemon/index', '/api/indexer-daemon/drain', '/api/watcher/start', '/api/watcher/stop', '/api/plugins/relic/sessions/sync', '/api/plugins/relic/adopt', '/api/plugins/relic/memory/sync', '/api/plugins/signal/pair', '/api/plugins/signal/unpair', '/api/plugins/signal/fed', '/api/plugins/signal/chat/send'].map((path) => ['POST', path]);
/** Reads that are closed as well. */
export const LISTED_GETS: Array<[method: string, path: string]> = ['/api/watcher/status', '/api/plugins/relic/status', '/api/memory/recall', '/api/memory/stats', '/api/plugins/signal/status', '/api/plugins/signal/chat', '/api/plugins/signal/peers/neo/tools', '/api/export/documents/settings', '/api/export/oracle-v2/collections', '/api/export/app/collections', '/api/export/stats', '/api/plugins/skills/list', '/api/plugins/skills/get', '/api/plugins/skills/file', '/api/plugins/skills/search', '/api/plugins/skills/sources', '/api/indexer-daemon/jobs', '/api/indexer-daemon/events', '/api/fleet-log/search', '/api/plugins/relic/sessions/list', '/api/lens/status', '/api/lens/sessions', '/api/lens/search', '/api/fleet-log/thread/abc'].map((path) => ['GET', path]);
/** The closed routes an admin login may read (LOGIN_READS); every other closed one takes the master token. */
export const READS = [['GET', '/api/plugins/oracle-dig'], ['HEAD', '/api/plugins/oracle-dig'], ...LISTED_GETS.filter(([, path]) => !/sources|relic|export|peers|watcher|recall|lens|fleet-log|events|signal\/chat/.test(path))] as Array<[method: string, path: string]>;
export const ACTS = [...CLOSED, ...LISTED, ...LISTED_GETS].filter(([method, path]) => !READS.some(([m, p]) => m === method && p === path)) as Array<[method: string, path: string]>;
/** The same acts on the plugin's own server. */
export const SERVER_ALIASES: Array<[method: string, path: string]> = [['POST', '/api/plugins/indexer-daemon/server/index'], ['POST', '/api/plugins/indexer-daemon/server/drain'], ['GET', '/api/plugins/indexer-daemon/server/jobs'],
  ['POST', '/api/plugins/arra-watcher/server/start'], ['POST', '/api/plugins/arra-watcher/server/stop']];
/** A vector engine's server. */
export const VECTOR_SERVERS: Array<[method: string, path: string]> = ['arra-vector-qdrant', 'zz-vectors', 'zz-old-engine'].flatMap((name) => [['GET', 'vectors/export'], ['POST', 'vectors/query'], ['POST', 'vectors/add'], ['DELETE', 'vectors/collection'], ['GET', 'health']]
  .map(([method, tail]) => [method!, `/api/plugins/${name}/server/${tail}`] as [string, string]));
export const LISTED_READS: Array<[method: string, path: string]> = ['/api/indexer-daemon/health', '/api/memory/worker'].map((path) => ['GET', path]);
export const OPEN: Array<[method: string, path: string]> = [['GET', '/api/zz-run/list'], ['POST', '/api/session/abc/summary']];

export async function masterKit(env: Record<string, string | undefined> = {}) {
  const root = tempDir('zz-master-');
  const calls = join(root, 'calls.txt');
  const undo = setEnv({ ...NONE, ZZ_CALLS: calls, ZZ_PROXY: undefined, ...env });
  pluginDir(root, 'oracle-dig', { version: '1.1.1', apiRoutes: [
    { path: '/api/plugins/oracle-dig', methods: ['GET', 'POST'], handler: 'hit' },
    { path: '/api/elsewhere', methods: ['GET'], handler: 'hit' },
  ] }, ENTRY);
  pluginDir(root, 'zz-sessions', { apiRoutes: [
    { path: '/api/lens/sessions/:id', methods: ['GET'], handler: 'hit' },
    { path: '/api/session/:id/summary', methods: ['POST'], handler: 'hit' },
  ] }, ENTRY);
  pluginDir(root, 'zz-run', {
    apiRoutes: [{ path: '/api/zz-run/now', methods: ['POST'], handler: 'hit', masterOnly: true }, { path: '/api/zz-run/list', methods: ['GET'], handler: 'hit' }],
    proxy: [{ path: '/api/zz-run/via', targetEnv: 'ZZ_PROXY', masterOnly: true }],
    server: { command: 'bun', args: ['server.ts'], autostart: false, masterOnly: true },
  }, ENTRY);
  const listed = [...LISTED, ...LISTED_GETS, ...LISTED_READS].map(([method, path]) => ({ path, methods: [method], handler: 'hit' }));
  pluginDir(root, 'zz-acts', { apiRoutes: listed }, ENTRY);
  pluginDir(root, 'zz-vectors', { server: { command: 'bun', args: ['server.ts'], autostart: false }, provides: ['vector'] }, ENTRY);
  pluginDir(root, 'zz-old-engine', { server: { command: 'bun', args: ['server.ts'], autostart: false }, vectorEngines: { zz: {} } }, ENTRY);
  for (const name of ['arra-vector-qdrant', 'indexer-daemon', 'arra-watcher']) pluginDir(root, name, { server: { command: 'bun', args: ['server.ts'], autostart: false } }, ENTRY);
  const runtime = await loadUnifiedPlugins({ dirs: [root, join(process.cwd(), 'src/plugins')] });
  const app = createApp({ unifiedPlugins: runtime });
  const fetchAll = wrapFetchChain((request) => app.fetch(request));
  return {
    /** Through the whole chain, as Bun.serve calls it. */
    askServer: (method: string, path: string, init: RequestInit = {}) => fetchAll(new Request(`http://localhost${path}`, { method, ...init })),
    ask: (method: string, path: string, init: RequestInit = {}) => app.handle(new Request(`http://localhost${path}`, { method, ...init })),
    ran: () => (existsSync(calls) ? readFileSync(calls, 'utf8').length : 0),
    close: undo,
  };
}
export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
/** The headers of an admin that opened the Studio of this server through `tailscale serve`; `ARRA_ADMIN_LOGINS` names boss@acme.test. */
export const LOGIN = { 'x-arra-peer-ip': '127.0.0.1', host: 'box.tailnet-name.ts.net:47778', 'x-forwarded-for': '100.64.0.7', 'tailscale-user-login': 'boss@acme.test', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' };
