/**
 * MCP door to the plugin catalog (Nat 2026-12-07: "make we can config and list over mcp", then "enable/disable/
 * install/uninstall"): oracle_plugins lists every plugin, oracle_plugin_set turns one on or off, changes its settings,
 * or resets it, oracle_plugin_install adds one from GitHub, oracle_plugin_uninstall removes an installed one. Thin callers, like ./menu.ts: in
 * HTTP-proxy mode the MCP server forwards them through mcp-rest-map to /api/plugins/catalog; embedded, the handler
 * sends the same request to the same routes in-process. Either way the rules that run are src/catalog/catalog.ts's.
 */
import type { ToolResponse } from './types.ts';
import { servedRuntimeOptions } from '../plugins/served-runtime.ts';

type Handle = { handle(request: Request): Promise<Response> };
let routes: Handle | null = null;

async function catalogApi(): Promise<Handle> {
  if (!routes) {
    const [{ Elysia }, list, set, install, uninstall] = await Promise.all([
      import('elysia'),
      import('../routes/plugins/catalog-list.ts'),
      import('../routes/plugins/catalog-set.ts'),
      import('../routes/plugins/install.ts'),
      import('../routes/plugins/uninstall.ts'),
    ]);
    routes = new Elysia().use(list.default).use(set.default.with(servedRuntimeOptions)).use(install.default.with(servedRuntimeOptions)).use(uninstall.default.with(servedRuntimeOptions));
  }
  return routes;
}

async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<ToolResponse> {
  const api = await catalogApi();
  const res = await api.handle(new Request(`http://arra.local${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const text = await res.text();
  return { content: [{ type: 'text', text }], ...(res.ok ? {} : { isError: true }) };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export const pluginsToolDef = {
  name: 'oracle_plugins',
  description: 'Every arra plugin: each Studio page, header tab and server feature belongs to one. Returns { plugins, counts, outline }; each plugin has tier (core = ships with arra, some cannot be turned off; standard = ships with arra, on by default; extra = installed), enabled and why, menu (its header tabs), pages, config (settings with current values), depends (+ dependRanges), dependents (plugins that list it in depends), extends/children, surfaces (MCP tools, API, CLI of installed plugins). name = one plugin, tier = only that tier, provides = only plugins that offer that (embedder, page, mcp, api, cli, server, menu; each plugin lists its own `provides`, derived from what it declares unless the manifest names it). Change one with oracle_plugin_set. Same as GET /api/plugins/catalog.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'one plugin, e.g. "forum"' },
      tier: { type: 'string', enum: ['core', 'standard', 'extra'] },
      provides: { type: 'string', description: 'only plugins that provide this, e.g. "embedder"' },
    },
  },
};

export async function handlePlugins(input: unknown): Promise<ToolResponse> {
  const args = isRecord(input) ? input : {};
  const query = new URLSearchParams();
  if (typeof args.name === 'string' && args.name) query.set('name', args.name);
  if (typeof args.tier === 'string' && args.tier) query.set('tier', args.tier);
  if (typeof args.provides === 'string' && args.provides) query.set('provides', args.provides);
  const qs = query.toString();
  return call('GET', `/api/plugins/catalog${qs ? `?${qs}` : ''}`);
}

export const pluginSetToolDef = {
  name: 'oracle_plugin_set',
  description: 'Turn a plugin on or off, change its settings, or reset it (read them first with oracle_plugins). Required plugins (search, knowledge, dashboard, admin, viz-data) cannot be turned off. Off takes its header tabs and pages with it at once. A plugin that others on depend on is refused (409, dependents lists them) unless force = true; with force the plugins that need it are degraded (alsoOff in the answer). An installed plugin\'s MCP tools and API follow at once (reloaded: true); a built-in plugin\'s server routes and jobs follow at the next restart (restart in the answer). config = { setting: value }, checked against the plugin\'s settings; null takes one back to its default. reset = true forgets the switch and the settings. Same as POST /api/plugins/catalog/:name.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'the plugin, e.g. "forum"' },
      enabled: { type: 'boolean', description: 'true = on, false = off' },
      config: { type: 'object', description: 'settings to change, e.g. { "limit": 12 }; null = back to the default' },
      reset: { type: 'boolean', description: 'true: back to the defaults (switch and settings)' },
      force: { type: 'boolean', description: 'true: switch it off even though plugins that are on depend on it (default: refused, naming them)' },
    },
    required: ['name'],
  },
};

export async function handlePluginSet(input: unknown): Promise<ToolResponse> {
  const args = isRecord(input) ? input : {};
  if (typeof args.name !== 'string' || !args.name) {
    return { content: [{ type: 'text', text: JSON.stringify({ error: 'name is required (oracle_plugins lists them)' }) }], isError: true };
  }
  return call('POST', `/api/plugins/catalog/${encodeURIComponent(args.name)}`, args);
}

export const pluginInstallToolDef = {
  name: 'oracle_plugin_install',
  description: 'Install an arra plugin from GitHub: source = "owner/repo" or https://github.com/owner/repo, ref = a branch or tag (optional). Cloned into the plugin dir maw uses (~/.maw/plugins); its plugin.json must pass the loader\'s checks; it runs with this server\'s rights and its page is trusted like Studio itself, so install only what the owner trusts; a name already installed or built in is refused. What its plugin.json depends on and is not installed is installed first, from the plugin indexes (listed under added in the answer); a dependency in no index, outside its version range, or a cycle refuses the whole install. It starts OFF unless enable = true (installing runs none of its code; turning it on does): check it with oracle_plugins name=..., then oracle_plugin_set enabled=true. Same as POST /api/plugins/install.',
  inputSchema: {
    type: 'object',
    properties: {
      source: { type: 'string', description: 'GitHub repo, e.g. "laris-co/maw-solar-plugin"' },
      ref: { type: 'string', description: 'branch or tag (default: the repo default branch)' },
      enable: { type: 'boolean', description: 'true: turn it on right after installing (default false)' },
    },
    required: ['source'],
  },
};

export async function handlePluginInstall(input: unknown): Promise<ToolResponse> {
  return call('POST', '/api/plugins/install', isRecord(input) ? input : {});
}

export const pluginUninstallToolDef = {
  name: 'oracle_plugin_uninstall',
  description: 'Uninstall an installed arra plugin: its folder moves to <plugin dir>/.removed/<name>-<time> (nothing is deleted; move it back to restore) and its switch and settings are forgotten. A plugin that others on depend on is refused (409, dependents lists them) unless force = true. Built-in plugins cannot be uninstalled: turn them off with oracle_plugin_set enabled=false. Same as POST /api/plugins/uninstall.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'the installed plugin, e.g. "solar"' },
      force: { type: 'boolean', description: 'true: uninstall it even though plugins that are on depend on it (default: refused, naming them)' },
    },
    required: ['name'],
  },
};

export async function handlePluginUninstall(input: unknown): Promise<ToolResponse> {
  return call('POST', '/api/plugins/uninstall', isRecord(input) ? input : {});
}
