import { Elysia } from 'elysia';
import { pingSocket, upgradePingSocket } from './routes/health/ping-ws.ts';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { configure, writePidFile, removePidFile } from './process-manager/index.ts';
import { PORT, ORACLE_DATA_DIR, VECTOR_URL } from './config.ts';
import { MCP_SERVER_NAME } from './const.ts';
import { db, sqlite, closeDb, indexingStatus, settings } from './db/index.ts';
import { seedMenuItems, type HasRoutes as SeedHasRoutes } from './db/seeders/menu-seeder.ts';
import { defaultUnifiedPluginDirs, loadUnifiedPlugins, seedUnifiedPluginMenuItems } from './plugins/unified-loader.ts';
import { createUnifiedPluginRouteMount, createUnifiedRuntimeRef, type UnifiedRuntimeRef } from './plugins/runtime-routes.ts';
import { swapUnifiedRuntimeWithLifecycle } from './plugins/runtime-reload.ts';
import { closePluginServers, startUnifiedPluginServers, sweepLeftoverPluginServers } from './plugins/unified-server.ts';
import { startCoreListeners } from './plugins/core-listeners.ts';
import { doorListeners } from './arra/door-listeners.ts';
import { syncPluginEmbedders } from './plugins/embedder-registration.ts';
import { syncPluginVectorEngines } from './plugins/vector-engine-registration.ts';
import { watchPluginManifests, type PluginManifestWatcher } from './plugins/watcher.ts';
import { closeCachedVectorStores } from './vector/factory.ts';
import { warmEmbeddingProviderDetection } from './vector/provider-detection.ts';
import { preflightVectorRuntime } from './vector/preflight.ts';
import { drainingResponseFor, isDraining, registerGracefulShutdown, runShutdownSteps, trackRequest } from './lifecycle/shutdown.ts';
import { PUBLIC_ENDPOINTS, apiRootResponse } from './routes/meta/endpoints.ts';
import { resolveServerHostname } from './server-host.ts';
import { validateStartupEnv } from './config/validate.ts';
import { warnIfLegacyDataDir } from './config/legacy-datadir-warn.ts';
import { printStartupBanner } from './lifecycle/banner.ts';
import { createStartupSelfTest, runStartupSelfTest } from './lifecycle/self-test.ts';
import { readStartupDbStatus, runtimeMiddleware } from './lifecycle/startup-context.ts';
import { createNotFoundMiddleware } from './middleware/not-found.ts';
import { openApiSpecHandler } from './openapi/index.ts';
import { logMiddlewareSwitches } from './middleware/switches.ts';
import { useMiddlewareChain, wrapFetchChain } from './middleware/chain.ts';
import { extensions } from './extensions/index.ts';
import { EXTENSION_ROUTES } from './extensions/routes.ts';
import { wireCatalog } from './catalog/boot.ts';
import { logExtensions } from './extensions/registry.ts';
import authRoutes from './routes/auth/routes.gen.ts';
import { settingsRoutes } from './routes/settings/index.ts';
import { createRoutes as createHealthRoutes } from './routes/health/routes.gen.ts';
import profileRoutes from './routes/profile/routes.gen.ts';
import searchRoutes from './routes/search/routes.gen.ts';
import filesRoutes from './routes/files/routes.gen.ts';
import { createRoutes as createPluginsRouter } from './routes/plugins/routes.gen.ts';
import { createRoutes as createMenuRoutes } from './routes/menu/routes.gen.ts';
import { menuItemsFromUnifiedPlugins } from './routes/menu/unified-plugin-menu.ts';
import { createRoutes as createMcpRoutes } from './routes/mcp/routes.gen.ts';
import metricsRoutes from './routes/metrics/routes.gen.ts';
import tenantsRoutes from './routes/tenants/routes.gen.ts';
import auditRoutes from './routes/audit/routes.gen.ts'; import federationRoutes from './routes/federation/routes.gen.ts';
import tiersRoutes from './routes/tiers/routes.gen.ts'; import contentTypesRoutes from './routes/content-types/routes.gen.ts'; import connectRoutes from './routes/connect/routes.gen.ts';
import { map3dBody } from './db/cached-inventory.ts';
import { cachedFtsCounts } from './db/fts-counts.ts'; import { startTailnetProbe } from './runtime/machine.ts';
import { DEFAULT_TENANT_ID } from './middleware/tenant.ts';
import { gatewayPlugin } from './gateway/index.ts';
import { simpleModeResponse } from './simple-mode.ts';
import pkg from '../package.json' with { type: 'json' };
import { arraRoutes, stampPeerIp, instructionsRoutes } from './arra/server-mount.ts';

type UnifiedRuntime = Awaited<ReturnType<typeof loadUnifiedPlugins>>;
type ServerSpec = { port: number; websocket: typeof pingSocket; fetch(request: Request, server?: { requestIP?(r: Request): { address: string } | null; upgrade?(r: Request, options: { data: unknown }): boolean }): Response | undefined | Promise<Response> }; // server: peer IP for the hub door (#3110)
type ElysiaApp = Elysia<any, any, any, any, any, any, any>;
type RouteModule = Parameters<ElysiaApp['use']>[0];
export interface StartServerOptions { writePidFile?: boolean }
export interface CreateAppOptions {
  unifiedPlugins: UnifiedRuntime;
  runtimeRef?: UnifiedRuntimeRef<UnifiedRuntime>;
  dataDir?: string;
  vectorUrl?: string;
}

// GMT+7 (Asia/Bangkok) ISO timestamp — the fleet's primary time zone.
function gmt7Now(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().replace('Z', '+07:00');
}

// Counts for the root status endpoint, from the same one-minute worker cache /api/health uses (src/db/fts-counts.ts).
// It ran `COUNT(*) FROM oracle_fts` on the server thread on every GET /: the 18-72 s shape. Until the first count
// lands, and on a blank instance with no tables yet, the two numbers are null (never a 500).
function rootCounts(): { documents: number | null; ftsIndexed: number | null; indexing: boolean | null } {
  const indexing = (() => {
    try { return ((sqlite.prepare('SELECT is_indexing AS c FROM indexing_status LIMIT 1').get() as { c: number } | undefined)?.c ?? 0) === 1; }
    catch { return null; }
  })();
  try {
    const counts = cachedFtsCounts();
    return counts.counting ? { documents: null, ftsIndexed: null, indexing } : { documents: counts.documents, ftsIndexed: counts.indexed, indexing };
  } catch { return { documents: null, ftsIndexed: null, indexing }; }
}

export function createApp({ unifiedPlugins, runtimeRef = createUnifiedRuntimeRef(unifiedPlugins), dataDir = ORACLE_DATA_DIR, vectorUrl = VECTOR_URL }: CreateAppOptions) {
  const app = useMiddlewareChain(new Elysia()) // order: src/middleware/switches.ts MIDDLEWARE
    .use(gatewayPlugin(dataDir, vectorUrl || undefined))
    .get('/swagger', () => Response.redirect('/api/docs', 308), { detail: { hide: true } })
    .get('/swagger/json', () => Response.redirect('/api/docs/json', 308), { detail: { hide: true } })
    .get('/api/openapi.json', () => Response.redirect('/api/docs/json', 308), { detail: { hide: true } })
    // Registered at '/api', which is the PUBLIC '/api/v1' — api-version.ts rewrites the
    // versioned prefix away before routing. Advertised as `api` and returned 404 until now.
    .get('/api', () => apiRootResponse(pkg.version), {
      detail: { tags: ['meta'], summary: 'API root — lists versioned endpoints' },
    })
    .get('/simple', ({ set }) => simpleModeResponse(set), { detail: { tags: ['frontend'], summary: 'Simple Mode entry page' } })
    .get('/', () => ({
      server: MCP_SERVER_NAME,
      version: pkg.version,
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      plugins: unifiedPlugins.pluginCount,
      pluginMcpTools: unifiedPlugins.mcpTools.length,
      counts: rootCounts(),
      docs: PUBLIC_ENDPOINTS.docs,
      api: PUBLIC_ENDPOINTS.api,
      endpoints: PUBLIC_ENDPOINTS,
      config: {
        port: Number(PORT),
        dataDir,
        vector: vectorUrl ? `proxy:${vectorUrl}` : 'local',
      },
      runtime: { bun: Bun.version },
      generatedAt: gmt7Now(),
    }));

  const routeModules = createServerRouteModules(unifiedPlugins, runtimeRef);
  mountRouteModules(app, routeModules);
  app.get('/api/docs/json', openApiSpecHandler(app), { detail: { hide: true } });
  app.use(createUnifiedPluginRouteMount(runtimeRef, { localRoutes: () => app.routes }));
  app.use(createNotFoundMiddleware(() => app.routes));
  return app;
}

export function createServerRouteModules(unifiedPlugins: UnifiedRuntime, runtimeRef: UnifiedRuntimeRef<UnifiedRuntime>): RouteModule[] {
  const healthRoutes = createHealthRoutes({ pluginCount: unifiedPlugins.pluginCount, pluginMcpToolCount: unifiedPlugins.mcpTools.length, pluginStatuses: unifiedPlugins.pluginStatuses, isDraining });
  const apiModules = [authRoutes, settingsRoutes, healthRoutes, profileRoutes, searchRoutes, filesRoutes, createPluginsRouter({ registry: () => runtimeRef.current.pluginRegistry(), runtimeRef }), metricsRoutes, tenantsRoutes, auditRoutes, federationRoutes, tiersRoutes, contentTypesRoutes, connectRoutes, arraRoutes, instructionsRoutes, ...(extensions().routes(EXTENSION_ROUTES) as RouteModule[])];
  return [...apiModules, createMcpRoutes({ runtimeRef }), createMenuRoutes({ pluginItems: () => menuItemsFromUnifiedPlugins(runtimeRef.current.menu) })];
}

export function mountRouteModules(app: ElysiaApp, modules: RouteModule[]): void {
  modules.forEach((mod, index) => {
    assertRouteModule(mod, index);
    app.use(mod as any);
  });
}

function assertRouteModule(mod: unknown, index: number): asserts mod is RouteModule {
  if (typeof mod !== 'function' && !(mod instanceof Elysia)) {
    throw new Error(`Invalid server route module at index ${index}`);
  }
}

// Bun closes a connection that sends nothing for 10 s by default. Slow answers wait on a worker instead of blocking
// the thread (src/db/background-count.ts), and a cold one can wait longer than that: right after a restart /api/stats
// and /api/map3d came back as "000 after 12 s" while the thread was idle (2026-12-07). 120 s lets them finish.
export const SERVER_IDLE_TIMEOUT_S = 120;

export async function startServer(options: StartServerOptions = {}): Promise<ReturnType<typeof Bun.serve>> {
  return Bun.serve({ ...(await createStartedApp(options)), hostname: resolveServerHostname(), idleTimeout: SERVER_IDLE_TIMEOUT_S });
}

export async function createStartedApp(options: StartServerOptions = {}): Promise<ServerSpec> {
  const pluginDirs = defaultUnifiedPluginDirs([join(import.meta.dir, 'plugins')]);
  wireCatalog(pluginDirs); // first: the plugin switch decides which extensions, jobs and plugins start (src/catalog)
  const startupConfig = validateStartupEnv();
  warnIfLegacyDataDir();
  resetIndexerStatus();
  const vectorPreflight = await preflightVectorRuntime({ warn: (message) => console.warn(message) });
  console.log('[Vector] mode:', vectorPreflight.vectorUrl ? 'proxy → ' + vectorPreflight.vectorUrl : vectorPreflight.vectorMode);
  void warmEmbeddingProviderDetection().catch((error) => console.warn('[Vector] embedding provider auto-detect failed:', error instanceof Error ? error.message : String(error)));
  logBusyTimeout();
  const ownsPidFile = options.writePidFile !== false;
  if (ownsPidFile) {
    configure({ dataDir: ORACLE_DATA_DIR, pidFileName: 'oracle-http.pid' });
    writePidFile({ pid: process.pid, port: Number(PORT), startedAt: new Date().toISOString(), name: 'oracle-http' });
  }
  extensions().startJobs({ sqlite }); // background jobs belong to extensions: src/extensions/
  registerGracefulShutdown({ close: async () => extensions().stopJobs() });

  const pluginWarn = (message: string) => console.warn(message);
  const onEmbedders = (embedders: Parameters<typeof syncPluginEmbedders>[0]) => { syncPluginEmbedders(embedders, { warn: pluginWarn }); }; // embedder plugins <-> embedding services
  const pluginDb = { sqlite, migrate: true }; // the only process that migrates plugin tables (plugin-db.ts, #3132)
  const onVectorEngines = (engines: Parameters<typeof syncPluginVectorEngines>[0]) => { syncPluginVectorEngines(engines, { warn: pluginWarn }); }; // vectorEngines[] -> the vector factory's registry
  const coreListeners = startCoreListeners(doorListeners); // core's reactions to plugin events (the hub door's), listening before any plugin starts
  registerGracefulShutdown({ close: () => coreListeners.stop() });
  const unifiedPlugins = await loadUnifiedPlugins({ dirs: pluginDirs, warn: pluginWarn, onEmbedders, onVectorEngines, db: pluginDb });
  await unifiedPlugins.init();
  const runtimeRef = createUnifiedRuntimeRef(unifiedPlugins);
  sweepLeftoverPluginServers(unifiedPlugins.servers, pluginWarn); // reports servers an earlier run left behind; never kills
  const runtimeLifecycle = { servers: await startUnifiedPluginServers(unifiedPlugins.servers, pluginWarn) };
  const pluginWatcher = watchPluginManifests({ dirs: pluginDirs, warn: pluginWarn, onEmbedders, onVectorEngines, db: pluginDb,
    onReload: (runtime) => swapUnifiedRuntimeWithLifecycle(runtimeRef, runtimeLifecycle, runtime, { warn: pluginWarn }) });
  registerGracefulShutdown({ close: async () => shutdown(runtimeRef.current, runtimeLifecycle.servers, pluginWatcher, ownsPidFile) });

  const app = createApp({ unifiedPlugins, runtimeRef });
  await seedMenus(app, unifiedPlugins);
  await announceStartup(app, startupConfig);
  warmMap3d();
  logMiddlewareSwitches(); void startTailnetProbe(); // this machine's tailnet name, read once for /api/health
  logExtensions(extensions());
  const serverFetch = wrapFetchChain((request: Request) => app.fetch(request));
  return { port: Number(PORT), websocket: pingSocket, fetch: (raw, server) => { if (upgradePingSocket(raw, server)) return undefined; const request = stampPeerIp(raw, server?.requestIP?.(raw)?.address); return drainingResponseFor(request) ?? trackRequest(() => serverFetch(request)); } };
}

/** Build the Map / Brain globe on the worker just after boot: cold it takes longer than the 30 s request timeout,
 *  so the first visitor after a restart got a 408 and an empty scene (2026-12-08). Kept 30 min, refreshed behind. */
function warmMap3d(): void {
  setTimeout(() => { void map3dBody(DEFAULT_TENANT_ID).catch(() => {}); }, 2_000).unref();
}

function resetIndexerStatus(): void {
  try {
    db.update(indexingStatus).set({ isIndexing: 0 }).where(eq(indexingStatus.id, 1)).run();
    console.log('🔮 Reset indexing status on startup');
  } catch {}
}

function logBusyTimeout(): void {
  try { console.log(`[DB] busy_timeout = ${JSON.stringify(sqlite.prepare('PRAGMA busy_timeout').get())}`); } catch {}
}

async function seedMenus(app: any, unifiedPlugins: UnifiedRuntime): Promise<void> {
  try {
    const result = seedMenuItems([app] as unknown as SeedHasRoutes[]);
    await seedUnifiedPluginMenuItems(unifiedPlugins.menu);
    console.log(`🔮 Menu seeded: ${result.inserted} inserted, ${result.updated} updated, ${result.preserved} preserved`);
  } catch (e) { console.error('⚠️  Menu seeder failed:', e); }
}

async function announceStartup(app: any, startupConfig: ReturnType<typeof validateStartupEnv>): Promise<void> {
  const dbStatus = () => readStartupDbStatus(() => db.select({ key: settings.key }).from(settings).limit(1).all());
  const middleware = runtimeMiddleware({ rateLimitTokensPerWindow: startupConfig.profile.rateLimit.tokensPerWindow, gatewayEnabled: Boolean(VECTOR_URL) || process.env.ORACLE_GATEWAY_HOT_RELOAD !== '0' });
  printStartupBanner({ version: pkg.version, port: Number(PORT), profile: startupConfig.profile.env, middleware, dbStatus: dbStatus() });
  await runStartupSelfTest({ checks: createStartupSelfTest({ dbPing: dbStatus, healthFetch: () => app.fetch(new Request(`http://127.0.0.1:${PORT}/api/health`)) }) });
}

async function shutdown(unifiedPlugins: UnifiedRuntime, unifiedServers: Awaited<ReturnType<typeof startUnifiedPluginServers>>, pluginWatcher: PluginManifestWatcher, ownsPidFile: boolean): Promise<void> {
  console.log('\n🔮 Shutting down gracefully...');
  await runShutdownSteps([
    { name: 'unified-plugin-watcher', run: () => { pluginWatcher.close(); } },
    { name: 'unified-plugins', run: () => unifiedPlugins.stop() },
    { name: 'unified-plugin-servers', run: async () => { await closePluginServers(); await unifiedServers.stop(); } },
    { name: 'vector-stores', run: () => closeCachedVectorStores() },
    { name: 'database', run: () => closeDb() },
    ...(ownsPidFile ? [{ name: 'pid-file', run: () => removePidFile() }] : []),
  ], console.warn);
  console.log('👋 Arra Oracle HTTP Server stopped.');
}

if (import.meta.main) {
  const server = await startServer();
  console.log(`🔮 Oracle HTTP Server listening on http://localhost:${server.port}`);
}
