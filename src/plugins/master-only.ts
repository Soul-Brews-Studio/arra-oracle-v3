/**
 * Plugin routes for the owner of this server only: they read session transcripts, or run something on the machine. The master token opens all of
 * them. An admin login opens the reads named in LOGIN_READS and nothing else (docs/admin-trust.md says why).
 * The route (method and path) is marked, the request is not judged: whatever the query or the body looks like, a caller
 * who is not the owner is refused before the plugin sees the request. A server with neither credential keeps them closed.
 *
 * A published plugin's route or tool that open-routes.ts does not name as open is closed too, whatever it does (closedByOmission says so in the log). The lists
 * below go by path and by tool name, so a copy of such a plugin under another name keeps them closed. A plugin marks its own with `"masterOnly": true` on an apiRoutes[], proxy[] or mcpTools[] entry, on `api` or on `server`. The lists below mark
 * the ones that do not say so themselves; a manifest cannot take a mark away. The refusal is masterOnlyFailure (route-guard.ts).
 */

import { SESSION_TOOLS, readsSessions } from '@/mcp/session-files-policy.ts';
import { isPublished, openByOmission, routeLeftOpen, segments, shape, toolLeftOpen } from './open-routes.ts';
import { deriveProvides, providesMatch, providesOf } from './provides.ts';
import type { NormalizedUnifiedPluginManifest, UnifiedMcpToolManifest } from './unified-manifest.ts';

/** Every route and tool of these plugins: `arra` runs server commands, `oracle-dig` reads transcripts. */
const PLUGINS = new Set(['arra', 'oracle-dig']);
/** These paths and all below them, whichever plugin declares them (a fork under another name, `sessions`, `relic`). */
const PATHS = ['/api/plugins/arra', '/api/arra', '/api/plugins/oracle-dig', '/api/lens', '/api/plugins/relic/sessions',
  '/api/export',
  '/api/plugins/signal/status', '/api/plugins/signal/chat',
  '/api/plugins/signal/peers',
  '/api/ask', // uses the language model the owner set up
  '/api/fleet-log',
  '/api/memory/recall', '/api/memory/search', '/api/memory/fanout', '/api/memory/stats', '/api/memory/tiers', '/api/memory/morning-tape',
  '/api/watcher/status', '/api/plugins/relic/status', '/api/plugins/arra-vector-chroma/status', '/api/plugins/arra-vector-cloudflare/status', '/api/plugins/arra-vector-qdrant/status', '/api/plugins/arra-vector-turbovec/status',
  '/api/plugins/skills',
  '/api/indexer-daemon/jobs', '/api/indexer-daemon/events', '/api/plugins/indexer-daemon/server',
];
/** Writes that act on this machine or on another oracle. */
const WRITES = [
  '/api/indexer-daemon/index', '/api/indexer-daemon/drain',
  '/api/plugins/relic/adopt', '/api/plugins/relic/memory/sync',
  '/api/plugins/signal/pair', '/api/plugins/signal/unpair', '/api/plugins/signal/fed',
  '/api/watcher/start', '/api/watcher/stop', '/api/plugins/arra-watcher/server',
];
/** Tools that do what a closed route does, under these names in any plugin. The ones that read session transcripts: mcp/session-files-policy.ts. */
const TOOLS = new Set(['oracle_ask', 'oracle_skills', 'oracle_relic', 'oracle_pair', 'oracle_unpair', 'oracle_signal_status', 'oracle_peer_tools', 'oracle_fed_call', 'oracle_chat_send', 'oracle_peer_call']);
const isRead = (method: string) => /^(GET|HEAD)$/i.test(method);
/** The closed routes that only read, as they are declared: an admin login opens these. A route that is not named here takes the master token, also one a plugin marks itself.
 * A read belongs here when it changes nothing and core can hold it to the space asked for, or it has nothing of a note in it. `skills/search` also fills its own vector cache. */
const LOGIN_READS = new Set([
  '/api/plugins/skills/list', '/api/plugins/skills/get', '/api/plugins/skills/file', '/api/plugins/skills/search',
  '/api/plugins/signal/status',
  '/api/plugins/oracle-dig', // from DIG_LOGIN_FROM on
  '/api/indexer-daemon/jobs',
  '/api/memory/stats'].map((path) => shape(path)));

/** Can a route declared as `declared` answer `listed` or something below it? A `:name` or `*` in it matches anything, so a wider route is closed with it. */
function covers(declared: string, listed: string): boolean {
  const own = segments(declared);
  for (const [i, want] of segments(listed).entries()) {
    const have = own[i];
    if (have === undefined) return false;
    if (have.endsWith('*') && want.startsWith(have.slice(0, -1))) return true;
    if (have !== want && !have.startsWith(':')) return false;
  }
  return true;
}

/** `path` as the manifest declares it (`<path>*` for a proxy, `<prefix>/*` for a server), `method` as the request names it. */
export const isMasterOnly = (plugin: string, method: string, path: string, marked?: boolean): boolean => isListed(plugin, method, path, marked) || !routeLeftOpen(plugin, method, path);
const isListed = (plugin: string, method: string, path: string, marked?: boolean): boolean =>
  marked === true || PLUGINS.has(plugin) || PATHS.some((listed) => covers(path, listed)) || (!isRead(method) && WRITES.some((listed) => covers(path, listed)));

/** The oracle-dig a login may read; with no readable version, or another plugin at that path, the route takes the master token. */
const DIG_LOGIN_FROM = '1.1.1', DIG = shape('/api/plugins/oracle-dig');
/** A semantic version whose numbers are short enough for Bun.semver, which throws on longer ones. */
const VERSION = /^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}(?:-[0-9A-Za-z-]{1,40}(?:\.[0-9A-Za-z-]{1,40})*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const canOrder = (version: string): boolean => { try { return VERSION.test(version) && Number.isInteger(Bun.semver.order(version, DIG_LOGIN_FROM)); } catch { return false; } };
const loginMayDig = (plugin: string, version = ''): boolean => plugin === 'oracle-dig' && canOrder(version) && Bun.semver.order(version, DIG_LOGIN_FROM) >= 0;
/** Of a closed route: may an admin login read it? `version` is the plugin's, as its loaded plugin.json says. */
export const loginMayRead = (plugin: string, method: string, path: string, version?: string): boolean =>
  isRead(method) && plugin !== 'arra' && LOGIN_READS.has(shape(path)) && (shape(path) !== DIG || loginMayDig(plugin, version));

type Marked = Pick<NormalizedUnifiedPluginManifest, 'name' | 'version' | 'apiRoutes' | 'mcpTools' | 'proxy' | 'server'>;
const closedRoutes = ({ name, version, apiRoutes }: Marked) => apiRoutes.flatMap(({ handler, methods, path, masterOnly }) =>
  (methods?.length ? methods : ['GET']).map((method) => ({ handler, closed: isMasterOnly(name, method, path, masterOnly), read: loginMayRead(name, method, path, version) })));

/**
 * Is a plugin's own server the owner's? Marked, or a vector engine. Core calls none since the engines were retired (#3461). An embedder's server stays reachable: core calls it over HTTP.
 */
export const isMasterOnlyServer = (plugin: NormalizedUnifiedPluginManifest): boolean =>
  plugin.server?.masterOnly === true || (!plugin.embedder && [...deriveProvides(plugin), ...providesOf(plugin)].some((value) => providesMatch([value], 'vector')));

/** What a plugin core does not know leaves open without saying so, for the log. */
export const leftOpenSilently = (plugin: NormalizedUnifiedPluginManifest): string | undefined => openByOmission(isMasterOnlyServer(plugin) && plugin.server ? { ...plugin, server: { ...plugin.server, masterOnly: true } } : plugin, (method, path) => isMasterOnly(plugin.name, method, path));

/** What a published plugin declares and nobody judged: closed, since open-routes.ts does not name it and no list here does. For the log, so that the next release names it. */
export function closedByOmission(plugin: NormalizedUnifiedPluginManifest): string | undefined {
  const { name, apiRoutes, proxy, server, mcpTools } = plugin;
  if (!isPublished(name)) return undefined;
  const ways = [...apiRoutes.flatMap((route) => (route.methods?.length ? route.methods : ['GET']).map((method) => ({ method, path: route.path, marked: route.masterOnly }))),
    ...proxy.map((item) => ({ method: 'ANY', path: `${item.path}*`, marked: item.masterOnly })),
    ...(server && !isMasterOnlyServer(plugin) ? [{ method: 'ANY', path: `/api/plugins/${name}/server/*`, marked: undefined }] : [])]
    .filter(({ method, path, marked }) => !isListed(name, method, path, marked) && !routeLeftOpen(name, method, path)).map(({ method, path }) => `${method} ${path}`);
  const tools = PLUGINS.has(name) ? [] : mcpTools.filter((tool) => tool.masterOnly !== true && !TOOLS.has(tool.name) && !SESSION_TOOLS.has(tool.name) && !toolLeftOpen(name, tool.name)).map((tool) => tool.name);
  return ways.length + tools.length ? `${name}: closed to everybody but the owner of this server, since this version of arra does not know them: ${[...ways, ...tools].join(', ')}. A newer arra may open them` : undefined;
}

/** Of any plugin: what says `"masterOnly": false` and is closed all the same, since a list here covers its path or a tool's name. For the log: its author would look for the reason. */
export function closedAnyway({ name, apiRoutes, proxy, mcpTools }: NormalizedUnifiedPluginManifest): string | undefined {
  const tools = mcpTools.filter((tool) => tool.masterOnly === false && (TOOLS.has(tool.name) || SESSION_TOOLS.has(tool.name))).map((tool) => tool.name);
  const ways = [...apiRoutes.flatMap((route) => (route.methods?.length ? route.methods : ['GET']).map((method) => ({ method, path: route.path, marked: route.masterOnly }))),
    ...proxy.map((item) => ({ method: 'ANY', path: `${item.path}*`, marked: item.masterOnly }))]
    .filter(({ method, path, marked }) => marked === false && isListed(name, method, path, marked)).map(({ method, path }) => `${method} ${path}`);
  return ways.length + tools.length ? `${name}: closed to everybody but the owner of this server although plugin.json says "masterOnly": false: ${[...ways, ...tools].join(', ')}. Core keeps that path, a path it takes in, or that tool name for the owner` : undefined;
}

/** Only the owner's (mcp/owner-tools.ts refuses the others): marked, listed above, or answered by the handler of a closed route. `oracle_dig` is judged by its arguments there. */
export function isMasterOnlyTool(plugin: Marked, tool: Pick<UnifiedMcpToolManifest, 'name' | 'handler' | 'masterOnly'>): boolean {
  if (tool.masterOnly === true || TOOLS.has(tool.name)) return true;
  if (tool.name === 'oracle_dig') return false;
  return !toolLeftOpen(plugin.name, tool.name) || closedRoutes(plugin).some((route) => route.closed && route.handler === tool.handler);
}

/**
 * May only the owner's call reach this handler through host.plugins.call? In a plugin core does not know, with nothing closed: no. Otherwise yes, unless an
 * open route or tool names it and no closed one does (a name nobody declares can be any function of the plugin).
 */
export function isMasterOnlyHandler(plugin: Marked, handler: string, args?: unknown): boolean {
  const ways = [...closedRoutes(plugin), ...plugin.mcpTools.map((tool) => ({ handler: tool.handler, closed: SESSION_TOOLS.has(tool.name) || readsSessions(tool.name, args) || isMasterOnlyTool(plugin, tool) }))];
  if (!isPublished(plugin.name) && !plugin.server?.masterOnly && !plugin.proxy.some((entry) => entry.masterOnly) && !ways.some((way) => way.closed)) return false;
  const named = ways.filter((way) => way.handler === handler);
  return !named.length || named.some((way) => way.closed);
}

/** Of such a handler: does it only answer routes an admin login may read? Then that login reaches it through another plugin as well. */
export function loginMayReadHandler(plugin: Marked, handler: string): boolean {
  const named = closedRoutes(plugin).filter((route) => route.handler === handler);
  return named.length > 0 && named.every((route) => route.read) && !plugin.mcpTools.some((tool) => tool.handler === handler);
}
