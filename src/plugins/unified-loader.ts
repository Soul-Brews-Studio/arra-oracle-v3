import { Elysia } from 'elysia';
import { type UnifiedCliSubcommandManifest, type UnifiedMcpToolManifest, type UnifiedMenuManifest } from './unified-manifest.ts';
import { degradedDependencyReason, sortPluginsByDependencies } from './dependency-resolver.ts';
import { pluginRegistryFromLoadedPlugins, type LoadedPluginRegistryEntry } from './registry.ts';
import { inNoSpace } from '../middleware/server-work.ts';
import { createUnifiedProxyRoute } from './proxy-surface.ts';
import { servesVectorSide } from './provides.ts';
import { stopUnifiedPluginServers, unifiedPluginServerRoutes, type UnifiedPluginServer } from './unified-server.ts';
import { registerPluginExportFormats } from './export-format-init.ts';
import type { PluginEmbedder } from './embedder-registration.ts';
import { discoverUnifiedPluginManifests, warnUnified, type LoadedUnifiedPlugin } from './unified-discovery.ts';
import { apiRoute, invoke, type LifecycleSource, type PluginCaller } from './unified-invoke.ts';
import { dropPluginHealth } from './sdk/health.ts';
import { announcePluginDestroyed, announcePluginLoaded, dropPluginSubscriptions } from './sdk/events.ts';
import { isPluginInvokeFailure, pluginFailureMessage } from './plugin-result.ts';
import { mcpToolNameClash, reservedMcpToolNames, setPluginMcpToolNames } from './reserved-tools.ts';
import { checkPluginDb, migratePluginDb, type PluginDbContext } from './plugin-db.ts';
import { defaultUnifiedPluginDirs } from './plugin-dirs.ts';
import { pluginOnNow, switchedOn } from './plugin-on.ts';
import { ownRoute, serverRoutePlugin, type OwnerFor, type RouteOwner } from './route-owner.ts';
import { closedAnyway, closedByOmission, isMasterOnly, isMasterOnlyHandler, isMasterOnlyServer, isMasterOnlyTool, leftOpenSilently, loginMayRead, loginMayReadHandler } from './master-only.ts';
import { standingOf } from './route-guard.ts';
import { inOneSpace } from './one-space.ts';
import { asOwner, askedBy, callerMay, type May } from './standing.ts';
import { loggedCall } from './call-log.ts';

const DEFAULT_TIMEOUT_MS = Number(process.env.ARRA_PLUGIN_TIMEOUT_MS ?? 5000);

type ElysiaApp = Elysia<any, any, any, any, any, any, any>;

export type { LoadedUnifiedPlugin };

export interface UnifiedLoaderOptions {
  dirs?: string[];
  warn?: (message: string) => void;
  timeoutMs?: number;
  /** Called with the embedder plugins each time the runtime is initialised (boot, reload): the server registers them (embedder-registration.ts). */
  onEmbedders?: (embedders: PluginEmbedder[]) => void;
  /** Where plugin-owned tables live (plugin-db.ts). Only src/server.ts passes `migrate: true`; without it nothing is migrated or guarded. */
  db?: PluginDbContext;
  /** Set by the stdio MCP process in ORACLE_API proxy mode (no `db`): a plugin that needs the local database answers this message and never opens it (plugin-db.ts). */
  dbUnavailable?: string;
  /** Tool names a plugin may not take (default: core's MCP tools, src/plugins/reserved-tools.ts). */
  reservedToolNames?: ReadonlySet<string>;
}

export type UnifiedPluginStatus = { name: string; status: 'ok' | 'degraded'; error?: string };

export interface UnifiedRuntime {
  pluginCount?: number;
  /** The folders it was loaded from: a plugin that is installed there but not loaded (switched off, or new since the last load) is read from them (src/mcp/moved-tool.ts). */
  dirs?: string[];
  routes: ElysiaApp[];
  mcpTools: Array<UnifiedMcpToolManifest & { plugin: string }>;
  menu: Array<UnifiedMenuManifest & { plugin: string }>;
  cliSubcommands: Array<UnifiedCliSubcommandManifest & { plugin: string }>;
  servers: UnifiedPluginServer[];
  embedders: PluginEmbedder[]; // plugins with `server` + `embedder`: registered as embedding services (embedder-registration.ts)
  /** `maxTimeoutMs` caps the tool's own `timeoutMs` for this call (remote MCP passes 120 s, #3157); `guest`: a member or a paired oracle asks, so callPlugin refuses it what is the owner's. */
  callMcpTool: (name: string, args?: unknown, limits?: { maxTimeoutMs?: number; guest?: boolean }) => Promise<unknown>;
  pluginStatuses: () => UnifiedPluginStatus[];
  pluginRegistry: () => LoadedPluginRegistryEntry[];
  init: () => Promise<void>;
  reload: () => Promise<void>;
  /** `reason` goes to `core:plugin-destroyed`: 'reload' when the plugin set is being swapped, 'shutdown' (default) otherwise. */
  stop: (reason?: 'shutdown' | 'reload' | 'disabled') => Promise<void>;
}

const warn = warnUnified;
function replaceAll<T>(target: T[], next: T[]): void { target.splice(0, target.length, ...next); }

function runtimeFrom(initialPlugins: LoadedUnifiedPlugin[], options: UnifiedLoaderOptions): UnifiedRuntime {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const routes: ElysiaApp[] = [];
  const mcpTools: UnifiedRuntime['mcpTools'] = [];
  const menu: UnifiedRuntime['menu'] = [];
  const cliSubcommands: UnifiedRuntime['cliSubcommands'] = [];
  const servers: UnifiedRuntime['servers'] = [];
  const embedders: UnifiedRuntime['embedders'] = [];
  const mcpInvokers = new Map<string, { plugin: LoadedUnifiedPlugin; tool: UnifiedMcpToolManifest }>();
  const initialized = new Set<string>();
  const loaded = new Set<string>(); // plugins whose core:plugin-loaded went out and whose core:plugin-destroyed has not
  const pluginStatus = new Map<string, UnifiedPluginStatus>();
  let plugins: LoadedUnifiedPlugin[] = [];
  let initRan = false;

  // Everything that reaches a plugin asks this first: the loaded set is only as fresh as the last reload (plugin-on.ts).
  const isOn = (name: string) => pluginOnNow(name, (wanted) => plugins.find((plugin) => plugin.manifest.name === wanted));
  const ofPluginsOn = <T extends { plugin: string }>(items: T[]): T[] => {
    const on = new Set([...new Set(items.map((item) => item.plugin))].filter(isOn));
    return items.every((item) => on.has(item.plugin)) ? items : items.filter((item) => on.has(item.plugin)); // the list itself when it can: a holder of it sees the next reload
  };
  const versionOf = (name: string) => plugins.find((plugin) => plugin.manifest.name === name)?.manifest.version;
  const ownerOf = (plugin: string, path: string, marked?: boolean): OwnerFor => (request) => ({ plugin, path, isOn: () => isOn(plugin), masterOnly: isMasterOnly(plugin, request.method, path, marked), loginReads: loginMayRead(plugin, request.method, path, versionOf(plugin)) });

  const callMcpTool = async (name: string, args?: unknown, limits?: { maxTimeoutMs?: number; guest?: boolean }): Promise<unknown> => loggedCall(['MCP', mcpInvokers.get(name)?.plugin.manifest.name ?? '-', name], async () => {
    const hit = mcpInvokers.get(name);
    if (!hit || !isOn(hit.plugin.manifest.name)) return { ok: false, error: `MCP tool not found: ${name}` };
    const may: May = () => limits?.guest !== true;
    return askedBy(may, () => invoke(hit.plugin, hit.tool.handler, { source: 'mcp', plugin: hit.plugin.manifest.name, args: [args], body: args }, Math.min(hit.tool.timeoutMs ?? timeoutMs, limits?.maxTimeoutMs ?? Infinity), callFor(may)));
  });
  /**
   * host.plugins.call: the caller's `depends` was checked in createHost; the target must be loaded and not refused. `may` says whether
   * whoever asked first may do what is closed (`true`: what is closed and only read, which an admin login may), however many plugins are in between. It is asked twice: the host's own caller,
   * and whoever the running work is for (standing.ts), since a host kept from init is used in anybody's request.
   */
  const callFor = (may: May): PluginCaller => (from, target, handler, args) => loggedCall(['CALL', from.manifest.name, target, handler], async () => {
    const hit = plugins.find((plugin) => plugin.manifest.name === target && !plugin.refused);
    if (!hit || !isOn(target)) return { ok: false, error: `plugin not loaded: ${target}` };
    const closed = isMasterOnlyHandler(hit.manifest, handler, args), owner = may(false) && callerMay(false), reads = closed && loginMayReadHandler(hit.manifest, handler);
    if (closed && !owner && !(reads && may(true) && callerMay(true))) return { ok: false, status: 403, error: `${handler} of plugin ${target} is for the owner of this server, and this request is not the owner's` };
    const chat = hit.manifest.mcpTools.some((tool) => tool.handler === handler && tool.implements?.includes('arra.chat/1')); // who sent a message is arra's word (mcp/peer-policy.ts), here too
    const said = chat ? { ...(args as object | undefined), from: `plugin:${from.manifest.name}` } : args;
    const run = () => invoke(hit, handler, { source: 'plugin', plugin: target, args: [said], body: said }, timeoutMs, callFor(may));
    return closed && !owner ? inOneSpace(run) : run();
  });
  const callPlugin = callFor(() => true);
  const invokeLifecycle = async (source: LifecycleSource, plugin: LoadedUnifiedPlugin) => {
    const result = await invoke(plugin, plugin.manifest.lifecycle?.[source], {
      source,
      plugin: plugin.manifest.name,
    }, timeoutMs, callPlugin);
    if (isPluginInvokeFailure(result)) {
      const error = pluginFailureMessage(result.error);
      pluginStatus.set(plugin.manifest.name, { name: plugin.manifest.name, status: 'degraded', error });
      warn(options, `${plugin.manifest.name}.${source} failed: ${error}`);
    } else {
      pluginStatus.set(plugin.manifest.name, { name: plugin.manifest.name, status: 'ok' });
      if (source === 'init') initialized.add(plugin.manifest.name);
    }
  };
  const init = () => asOwner(() => inNoSpace(async () => { // also when a request with a space switched the plugin: what init starts outlives it
    for (const plugin of plugins) {
      const name = plugin.manifest.name;
      if (!plugin.refused) { // a dependency whose init or migration failed just now: its dependents do not run either (#3162)
        const gone = degradedDependencyReason(plugin, (dependency) => pluginStatus.get(dependency));
        if (gone) { plugin.refused = gone; pluginStatus.set(name, { name, status: 'degraded', error: gone }); warn(options, `${name}: ${gone}; it will not run`); }
      }
      if (plugin.refused) continue; // degraded since discovery: never runs
      if (await migratePluginDb(plugin, options, pluginStatus)) continue;
      if (plugin.manifest.exportFormats.length) {
        const error = await registerPluginExportFormats(plugin, timeoutMs);
        if (error) { pluginStatus.set(name, { name, status: 'degraded', error }); continue; }
      }
      if (plugin.manifest.lifecycle?.init && !initialized.has(name)) await invokeLifecycle('init', plugin);
      if (pluginStatus.get(name)?.status !== 'degraded' && !loaded.has(name)) {
        loaded.add(name);
        await announcePluginLoaded({ plugin: name, version: plugin.manifest.version, dir: plugin.dir });
      }
    }
    initRan = true;
    options.onEmbedders?.([...embedders]);
  }));
  const stop = (reason: 'shutdown' | 'reload' | 'disabled' = 'shutdown') => asOwner(() => inNoSpace(async () => {
    for (const plugin of [...plugins].reverse()) {
      if (plugin.refused) continue;
      const name = plugin.manifest.name;
      const { lifecycle } = plugin.manifest;
      if (lifecycle?.destroy && !(lifecycle.init && !initialized.has(name))) await invokeLifecycle('destroy', plugin);
      if (loaded.delete(name)) await announcePluginDestroyed(name, reason);
      dropPluginHealth(name); // its /api/health section too: the next init contributes again
      dropPluginSubscriptions(name); // what its init subscribed to goes with it; the next init subscribes again
    }
    initialized.clear();
    initRan = false;
  }));
  const toolClash = new Map<string, string>(); // plugin -> why one of its tools is not served (a lifecycle result must not wash it out)
  const pluginStatuses = () => plugins.filter(switchedOn).map((plugin) => {
    const status = pluginStatus.get(plugin.manifest.name) ?? { name: plugin.manifest.name, status: 'ok' as const };
    const clash = toolClash.get(plugin.manifest.name);
    return clash && status.status === 'ok' ? { name: plugin.manifest.name, status: 'degraded' as const, error: clash } : status;
  });
  const pluginRegistry = () => pluginRegistryFromLoadedPlugins(plugins, pluginStatuses(), mcpTools);
  const rebuild = (next: LoadedUnifiedPlugin[]) => {
    plugins = next; mcpInvokers.clear(); pluginStatus.clear(); initialized.clear(); toolClash.clear();
    replaceAll(routes, []); replaceAll(mcpTools, []); replaceAll(menu, []); replaceAll(cliSubcommands, []); replaceAll(servers, []); replaceAll(embedders, []);
    for (const plugin of plugins) {
      if (!plugin.refused) plugin.refused = degradedDependencyReason(plugin, (dependency) => pluginStatus.get(dependency)); // its dependency's database is not migrated (#3162)
      pluginStatus.set(plugin.manifest.name, plugin.refused ? { name: plugin.manifest.name, status: 'degraded', error: plugin.refused } : checkPluginDb(plugin, options.db, options.dbUnavailable));
      if (plugin.refused) continue;
      for (const line of [leftOpenSilently(plugin.manifest) ?? closedByOmission(plugin.manifest), closedAnyway(plugin.manifest)]) if (line) warn(options, line);
      for (const tool of plugin.manifest.mcpTools) {
        if (tool.enabled === false) continue;
        if ((options.reservedToolNames ?? reservedMcpToolNames()).has(tool.name)) { const why = mcpToolNameClash(plugin.manifest.name, tool.name); toolClash.set(plugin.manifest.name, [toolClash.get(plugin.manifest.name), why].filter(Boolean).join('; ')); warn(options, why); continue; }
        mcpTools.push({ ...tool, plugin: plugin.manifest.name, ...(isMasterOnlyTool(plugin.manifest, tool) && { masterOnly: true }) }); mcpInvokers.set(tool.name, { plugin, tool });
      }
      for (const route of plugin.manifest.apiRoutes) routes.push(ownRoute(apiRoute(plugin, route, timeoutMs, (request) => callFor(standingOf(request)), () => isOn(plugin.manifest.name)), ownerOf(plugin.manifest.name, route.path, route.masterOnly)));
      for (const proxy of plugin.manifest.proxy) routes.push(ownRoute(createUnifiedProxyRoute(plugin.manifest.name, proxy, () => isOn(plugin.manifest.name)), ownerOf(plugin.manifest.name, `${proxy.path}*`, proxy.masterOnly)));
      if (plugin.manifest.server) servers.push({ ...plugin.manifest.server, masterOnly: isMasterOnlyServer(plugin.manifest), plugin: plugin.manifest.name, dir: plugin.dir, routePrefix: `/api/plugins/${plugin.manifest.name}/server`, vectorSide: servesVectorSide(plugin.manifest) });
      if (plugin.manifest.server && plugin.manifest.embedder) embedders.push({ plugin: plugin.manifest.name, routePrefix: `/api/plugins/${plugin.manifest.name}/server`, embedder: plugin.manifest.embedder });
      for (const item of plugin.manifest.menu) menu.push({ ...item, plugin: plugin.manifest.name });
      for (const command of plugin.manifest.cliSubcommands) cliSubcommands.push({ ...command, plugin: plugin.manifest.name });
    }
    if (servers.length) {
      const owners = new Map(servers.map((server) => [server.plugin, ownerOf(server.plugin, `${server.routePrefix}/*`, server.masterOnly)]));
      const nobody: RouteOwner = { plugin: '', path: '/api/plugins/:name/server/*', isOn: () => true, masterOnly: false }; // a name with no server: the app itself answers 404
      routes.push(ownRoute(unifiedPluginServerRoutes(servers, isOn), (request) => { const name = serverRoutePlugin(request); return name === null ? undefined : (owners.get(name) ?? (() => nobody))(request); }));
    }
    runtime.pluginCount = plugins.length; setPluginMcpToolNames(mcpTools.map((tool) => tool.name));
  };
  const reload = async () => {
    const shouldInit = initRan, ran = [...servers];
    if (shouldInit) await stop('reload');
    rebuild(sortPluginsByDependencies(await discoverUnifiedPluginManifests(options), { warn: options.warn }));
    await stopUnifiedPluginServers(ran.filter((old) => !servers.some((server) => server.plugin === old.plugin))); // a plugin that is gone or off keeps no process
    if (shouldInit) await init();
  };
  const runtime: UnifiedRuntime = { pluginCount: 0, dirs: options.dirs ?? defaultUnifiedPluginDirs(), routes, get mcpTools() { return ofPluginsOn(mcpTools); }, get menu() { return ofPluginsOn(menu); }, cliSubcommands, servers, embedders, callMcpTool, pluginStatuses, pluginRegistry, init, reload, stop };
  rebuild(initialPlugins);
  return runtime;
}

export async function loadUnifiedPlugins(options: UnifiedLoaderOptions = {}): Promise<UnifiedRuntime> {
  try {
    const plugins = await discoverUnifiedPluginManifests(options);
    return runtimeFrom(sortPluginsByDependencies(plugins, { warn: options.warn }), options);
  } catch (error) {
    warn(options, `loader disabled: ${error instanceof Error ? error.message : String(error)}`);
    return runtimeFrom([], options);
  }
}

export type UnifiedPluginMenuSeedItem = UnifiedMenuManifest & { plugin: string };
export async function seedUnifiedPluginMenuItems(items: UnifiedPluginMenuSeedItem[]): Promise<void> { return (await import('./unified-menu-seeder.ts')).seedUnifiedPluginMenuItems(items); }
export { defaultUnifiedPluginDirs };
export { discoverUnifiedPluginManifests, setUnifiedPluginSwitch, setUnifiedRescanListener } from './unified-discovery.ts';
