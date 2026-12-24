// The real server app, the real loader, the real saved switch, and one plugin with every kind of route. Each call that
// reaches the plugin's code adds a line to `calls`, so a test sees whether it ran, not only what was answered.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { pluginSwitch, readCatalog } from '@/catalog/catalog.ts';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '@/catalog/state.ts';
import { db, menuItems, setSetting } from '@/db/index.ts';
import { wrapFetchChain } from '@/middleware/chain.ts';
import { setUnifiedDependencyView } from '@/plugins/dependency-external.ts';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { loadUnifiedPlugins, setUnifiedPluginSwitch } from '@/plugins/unified-loader.ts';
import { seedUnifiedPluginMenuItems } from '@/plugins/unified-menu-seeder.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

export const NAME = 'zz-switch';
const NO_CREDENTIALS = Object.fromEntries(['ARRA_API_TOKEN', 'ARRA_API_KEY', 'ORACLE_MCP_HTTP_TOKEN', 'ARRA_ADMIN_LOGINS', 'ORACLE_TENANT_TOKENS', 'ORACLE_TENANT_API_KEYS', 'ORACLE_PRIVATE_SPACES'].map((key) => [key, undefined]));
export const ROUTES: Array<[method: string, path: string]> = [
  ['GET', '/api/zz-switch/get'], ['HEAD', '/api/zz-switch/get'], ['POST', '/api/zz-switch/get'],
  ['PUT', '/api/zz-switch/all'], ['OPTIONS', '/api/zz-switch/all'], ['DELETE', '/api/zz-switch/any/a/b'], ['GET', '/api/zz-switch/one/7'],
  ['GET', '/simple/zz-switch'], ['GET', '/api/zz-switch/proxy/deep/path'], ['GET', `/api/plugins/${NAME}/server/ping`], ['GET', `/api/plugins/${NAME}/server/health`],
];

export async function offKit(manifest: Record<string, unknown> = {}, slowDestroy = false) {
  const root = tempDir('zz-switch-');
  const calls = join(root, 'calls.txt');
  const undoEnv = setEnv({ ...NO_CREDENTIALS, ZZ_CALLS: calls, ZZ_PROXY: undefined, ARRA_PLUGIN_DIRS: root });
  mkdirSync(root, { recursive: true });
  const dir = pluginDir(root, NAME, {
    apiRoutes: [
      { path: '/api/zz-switch/get', methods: ['GET', 'POST'], handler: 'hit' },
      { path: '/api/zz-switch/all', methods: ['ALL'], handler: 'hit' },
      { path: '/api/zz-switch/any/*', methods: ['ALL'], handler: 'hit' },
      { path: '/api/zz-switch/one/:id', methods: ['GET'], handler: 'hit' },
      { path: '/simple/zz-switch', methods: ['GET'], handler: 'hit' },
    ],
    proxy: [{ path: '/api/zz-switch/proxy', targetEnv: 'ZZ_PROXY' }],
    server: { command: 'bun', args: ['server.ts'], autostart: false },
    mcpTools: [{ name: 'zz_switch_tool', description: 'made up', inputSchema: { type: 'object' }, handler: 'hit', readOnly: true }],
    menu: [{ label: 'ZZ', path: '/zz-switch', section: 'workspace' }],
    ...(slowDestroy ? { lifecycle: { init: 'start', destroy: 'slow' } } : {}),
    ...manifest,
  }, `import { appendFileSync } from 'node:fs';
export function hit(ctx) { appendFileSync(process.env.ZZ_CALLS, ctx.source + '\\n'); return { ok: true, body: { plugin: ctx.plugin } }; }
export function start() { return { ok: true }; }
export async function slow() { await Bun.sleep(400); return { ok: true }; }
`);
  writeFileSync(join(dir, 'server.ts'), `Bun.serve({ hostname: '127.0.0.1', port: Number(process.env.PORT), fetch: () => Response.json({ pid: process.pid }) });\n`);
  setSetting(PLUGIN_STATE_SETTING, null);
  configureInstalledPlugins([root]);
  setUnifiedPluginSwitch(pluginSwitch);
  setUnifiedDependencyView(() => { const all = new Map(readCatalog().map((p) => [p.name, p])); return (name) => { const p = all.get(name); return p && { version: p.version ?? '1.0.0', enabled: p.enabled }; }; });
  const runtime = await loadUnifiedPlugins({ dirs: [root] });
  await runtime.init();
  await seedUnifiedPluginMenuItems(runtime.menu); // as src/server.ts does at start
  const ref = createUnifiedRuntimeRef(runtime);
  const app = createApp({ unifiedPlugins: runtime, runtimeRef: ref });
  const fetchAll = wrapFetchChain((request) => app.fetch(request));
  return {
    app, dir, ref, root, runtime,
    ask: (method: string, path: string, init: RequestInit = {}) => app.handle(new Request(`http://localhost${path}`, { method, ...init })),
    /** Through the whole chain, as Bun.serve calls it. */
    askServer: (method: string, path: string, init: RequestInit = {}) => fetchAll(new Request(`http://localhost${path}`, { method, ...init })),
    set: (path: string, body: unknown, method = 'POST') => app.handle(new Request(`http://localhost${path}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })),
    ran: () => (existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean).length : 0),
    async close() {
      await runtime.stop();
      setSetting(PLUGIN_STATE_SETTING, null);
      db.delete(menuItems).where(eq(menuItems.path, '/zz-switch')).run();
      configureInstalledPlugins([]);
      setUnifiedPluginSwitch(null);
      setUnifiedDependencyView(null);
      undoEnv();
    },
  };
}
export type OffKit = Awaited<ReturnType<typeof offKit>>;

/** Status and body with the path taken out: what a path nobody serves answers must be the very same. */
export async function answer(kit: OffKit, method: string, path: string) {
  const res = await kit.ask(method, path);
  return { status: res.status, allow: res.headers.get('allow'), body: (await res.text()).replaceAll(path, '<path>') };
}
