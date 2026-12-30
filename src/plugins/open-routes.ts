/**
 * What the published plugins leave open, and why: every route, plugin server and tool of theirs that anybody who reaches this server may
 * call. Whatever a plugin of PUBLISHED declares that is not named here is closed (master-only.ts), a GET as well, so a new version cannot
 * open a door before somebody decided. tests/build/published-plugins-judged.test.ts holds both lists next to the published manifests.
 *
 * "Published" is a list of names in this file, not a question to the plugin index: who may call a route must not depend on whether GitHub
 * answers. A plugin published after this version of core was made is one core does not know. Such a plugin follows its own plugin.json: open unless it says `"masterOnly": true`. Closing those would break a plugin an
 * admin chose to install without telling its author; instead the loader names what says nothing (`openByOmission`).
 */
import type { NormalizedUnifiedPluginManifest } from './unified-manifest.ts';

/** The plugin's own query is held to one space (each was read for it), and core refuses in front: tests/http/plugins/spaces/ asks every line. For HTTP:
 *  through host.plugins.call there is no request, so a plugin that reads the header there (time-travel) answers for the default space. */
export const ONE_SPACE = 'works in one space, the one core checked before the plugin is asked: a private space named without its token never arrives, and no space named is the default one';
const EMBEDS = 'every process of this install that makes vectors calls it (server, stdio, reindex)';
/** Every plugin we publish or ship, by the name in its plugin.json. One with no line in OPEN has nothing open. */
const PUBLISHED: ReadonlySet<string> = new Set(['arra', 'arra-embed-chippy', 'arra-embed-ollama', 'arra-embed-openai', 'arra-federation', 'arra-vector-chroma', 'arra-vector-cloudflare', 'arra-vector-qdrant',
  'arra-vector-turbovec', 'arra-watcher', 'ask', 'brain-view', 'brain-wasm', 'canvas', 'example', 'export', 'feed', 'fleet-log', 'forum', 'hub', 'indexer-daemon', 'memory-tiers', 'office-8bit', 'oracle-dig',
  'relic', 'schedule', 'sessions', 'signal', 'skills', 'time-travel', 'views']);
export const isPublished = (plugin: string): boolean => PUBLISHED.has(plugin);
/** plugin -> [why, ...what]: `METHOD path`, `ANY path` for a plugin server, or a tool name. */
const OPEN: Record<string, ReadonlyArray<readonly [why: string, ...what: string[]]>> = {
  'arra-embed-chippy': [[EMBEDS, 'ANY /api/plugins/arra-embed-chippy/server/*']],
  'arra-embed-ollama': [[EMBEDS, 'ANY /api/plugins/arra-embed-ollama/server/*']],
  'arra-embed-openai': [[EMBEDS, 'ANY /api/plugins/arra-embed-openai/server/*']],
  'arra-federation': [['nodes of the mesh, which hold no credential of this server, ask and register themselves; it lists what they said and the address this server is set up with, no notes',
    'GET /api/federation/status', 'GET /api/federation/capabilities', 'GET /api/federation/mesh/nodes', 'POST /api/federation/mesh/nodes/register']],
  canvas: [['pictures and their settings, no notes', 'GET /api/canvas/plugins', 'GET /api/canvas/plugins/:id', 'GET /api/canvas/registry', 'GET /api/canvas/metadata', 'GET /api/plugins/canvas', 'GET /api/plugins/canvas/:id']],
  example: [['the sample says hello', 'GET /api/plugins/example/hello', 'oracle_example_hello']],
  feed: [[ONE_SPACE, 'GET /api/feed/'], ['agents report here and hold no credential; the plugin asks for a session only where a password login is set up', 'POST /api/feed/']],
  forum: [[ONE_SPACE, 'POST /api/thread', 'GET /api/thread/:id', 'PATCH /api/thread/:id/status', 'GET /api/threads', 'oracle_thread', 'oracle_threads', 'oracle_thread_read', 'oracle_thread_update']],
  hub: [['the hub door answers private addresses only, and a join also takes a code that works once', 'GET /api/federation/hub', 'POST /api/federation/join'],
    ['the hub door asks for a live node token itself, and searches and reads only the notes nodes shared', 'POST /api/federation/share', 'GET /api/federation/vault',
    'GET /api/federation/search', 'GET /api/federation/doc/:id', 'GET /api/federation/snapshots', 'GET /api/federation/snapshots/:file', 'PUT /api/federation/snapshots/:file']],
  'indexer-daemon': [['up or down and how many wait, for a monitor', 'GET /api/indexer-daemon/health']],
  'memory-tiers': [[ONE_SPACE, 'POST /api/memory/save', 'POST /api/memory/closeout', 'GET /api/memory/consolidation/pending', 'GET /api/memory/consolidation/suggestions', 'POST /api/memory/consolidation/:id/approve',
    'POST /api/memory/consolidation/:id/reject', 'POST /api/memory/consolidation/suggestions/:id/approve', 'POST /api/memory/consolidation/suggestions/:id/reject'], ['is the background worker running, no notes', 'GET /api/memory/worker']],
  'oracle-dig': [['stores a finding; asked for transcripts it is the owner\'s (mcp/session-files-policy.ts)', 'oracle_dig']],
  schedule: [[ONE_SPACE, 'GET /api/schedule', 'POST /api/schedule', 'GET /api/schedule/md', 'PATCH /api/schedule/:id', 'oracle_schedule_add', 'oracle_schedule_list']],
  sessions: [['writes a note about a session, reads no transcript', 'POST /api/session/:id/summary', 'oracle_session_summarize']],
  signal: [['a paired oracle calls these two; core says who it is, and a bye is signed', 'oracle_chat_receive', 'oracle_pair_bye']],
  'time-travel': [[ONE_SPACE, 'GET /api/plugins/time-travel/days', 'GET /api/plugins/time-travel/day', 'GET /api/plugins/time-travel/when']],
};

export const segments = (path: string): string[] => path.toLowerCase().split('/').filter(Boolean);
/** A declared path without the names of its parameters. */
export const shape = (path: string): string => segments(path).map((part) => (part.startsWith(':') ? ':' : part)).join('/');
const wayOf = (method: string, path: string) => `${method.toUpperCase() === 'HEAD' ? 'GET' : method.toUpperCase()} ${shape(path)}`;
const named = new Map(Object.entries(OPEN).map(([plugin, lines]) => [plugin, new Set(lines.flatMap(([, ...what]) => what.map((way) => {
  const [method, path] = way.split(' ');
  return path ? wayOf(method, path) : way;
})))]));

/** May anybody call this route? True for a plugin core does not know: its own manifest decides. */
export const routeLeftOpen = (plugin: string, method: string, path: string): boolean => {
  const open = named.get(plugin);
  return !isPublished(plugin) || !!open?.has(wayOf(method, path)) || !!open?.has(wayOf('ANY', path));
};
export const toolLeftOpen = (plugin: string, tool: string): boolean => !isPublished(plugin) || !!named.get(plugin)?.has(tool);
/** Every line, for the test that holds it against the published manifests. */
export const openWays = (): Array<{ plugin: string; way: string; why: string }> => Object.entries(OPEN).flatMap(([plugin, lines]) => lines.flatMap(([why, ...what]) => what.map((way) => ({ plugin, way, why }))));

/** For a plugin core does not know: the routes, proxies and server that say nothing about who may call them, as one line for the log. */
export function openByOmission({ name, apiRoutes, proxy, server }: Pick<NormalizedUnifiedPluginManifest, 'name' | 'apiRoutes' | 'proxy' | 'server'>, closed: (method: string, path: string) => boolean): string | undefined {
  if (isPublished(name)) return undefined;
  const silent = [
    ...apiRoutes.filter((route) => route.masterOnly === undefined).flatMap((route) => (route.methods?.length ? route.methods : ['GET']).map((method) => [method, route.path])),
    ...proxy.filter((item) => item.masterOnly === undefined).map((item) => ['ANY', `${item.path}*`]),
    ...(server && server.masterOnly === undefined ? [['ANY', `/api/plugins/${name}/server/*`]] : []),
  ].filter(([method, path]) => !closed(method, path)).map((way) => way.join(' '));
  return silent.length ? `${name}: open to whoever reaches this server, since plugin.json does not say who may call them: ${silent.join(', ')}. Say "masterOnly": true or false on each` : undefined;
}
