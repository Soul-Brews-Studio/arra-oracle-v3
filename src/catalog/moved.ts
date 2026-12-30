/**
 * Features that left core for a plugin repo (#3135, docs/plugin-split/RECIPE.md section 4).
 *
 * One entry per line, key = plugin name. The phase B PR of a move adds its line here; nothing else is needed for the
 * hint. `paths` are URL prefixes (matched on whole segments: `/api/threads` covers `/api/threads/7`) or exact paths
 * that used to be core routes; a `:name` segment matches any one non-empty segment (`/api/session/:id/summary` covers
 * `/api/session/abc/summary`, never `/api/session/stats`). `tools` are the MCP tool names that moved. A request for a
 * moved path that no core or installed plugin route answers gets a 404 that says where the feature went; it never shadows a real route.
 * `tests/build/moved-features.test.ts` fails when a listed path is still served by core.
 */
export interface MovedFeature { repo: string; paths: string[]; tools?: string[] }

export const MOVED: Record<string, MovedFeature> = {
  'fleet-log': { repo: 'Soul-Brews-Studio/arra-fleet-log', paths: ['/api/fleet-log'] },
  feed: { repo: 'Soul-Brews-Studio/arra-feed', paths: ['/api/feed'] },
  hub: { repo: 'Soul-Brews-Studio/arra-hub', paths: ['/api/federation/hub', '/api/federation/join', '/api/federation/share', '/api/federation/vault', '/api/federation/search', '/api/federation/doc', '/api/federation/snapshots'] },
  'arra-federation': { repo: 'Soul-Brews-Studio/arra-federation', paths: ['/api/federation/status', '/api/federation/capabilities', '/api/federation/mesh/nodes'] },
  'oracle-dig': { repo: 'Soul-Brews-Studio/arra-oracle-dig', paths: ['/api/plugins/oracle-dig'], tools: ['oracle_dig', 'oracle_sessions'] },
  canvas: { repo: 'Soul-Brews-Studio/arra-canvas', paths: ['/api/canvas'] },
  ask: { repo: 'Soul-Brews-Studio/arra-ask', paths: ['/api/ask'], tools: ['oracle_ask'] },
  export: { repo: 'Soul-Brews-Studio/arra-export', paths: ['/api/export'] },
  'arra-watcher': { repo: 'Soul-Brews-Studio/arra-watcher', paths: ['/api/watcher'] },
  forum: { repo: 'Soul-Brews-Studio/arra-forum', paths: ['/api/thread', '/api/threads'], tools: ['oracle_thread', 'oracle_threads', 'oracle_thread_read', 'oracle_thread_update'] },
  sessions: { repo: 'Soul-Brews-Studio/arra-sessions', paths: ['/api/lens', '/api/session/:id/summary'], tools: ['oracle_session_list', 'oracle_session_get', 'oracle_session_search', 'oracle_session_summarize'] },
  'indexer-daemon': { repo: 'Soul-Brews-Studio/arra-indexer-daemon', paths: ['/api/indexer-daemon'] },
  'memory-tiers': { repo: 'Soul-Brews-Studio/arra-memory-tiers', paths: ['/api/memory'] },
  schedule: { repo: 'Soul-Brews-Studio/arra-schedule', paths: ['/api/schedule'], tools: ['oracle_schedule_add', 'oracle_schedule_list'] },
};

export const MOVED_INSTALL = 'POST /api/plugins/install {"source":"<repo>","enable":true}, or the Studio Plugins page, Available tab';

export interface MovedHint { error: 'moved to plugin'; plugin: string; repo: string; install: string }

function installHint(repo: string): string {
  return MOVED_INSTALL.replace('<repo>', repo);
}

function hintFor(plugin: string, feature: MovedFeature): MovedHint {
  return { error: 'moved to plugin', plugin, repo: feature.repo, install: installHint(feature.repo) };
}

// `/api/v1/x` is the same route as `/api/x` (the versioned prefix is rewritten away before routing).
function unversioned(pathname: string): string {
  return pathname.startsWith('/api/v1/') ? `/api/${pathname.slice('/api/v1/'.length)}` : pathname;
}

// A `:name` segment in a listed path matches any one non-empty segment (`/api/session/:id/summary` covers `/api/session/abc/summary`
// and anything below it, never `/api/session/stats`).
function coversWithParams(base: string, pathname: string): boolean {
  const want = base.split('/');
  const got = pathname.split('/');
  return got.length >= want.length && want.every((seg, i) => (seg.startsWith(':') ? got[i] !== '' : seg === got[i]));
}

function covers(prefix: string, pathname: string): boolean {
  const base = prefix.length > 1 && prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
  if (base.includes('/:')) return coversWithParams(base, pathname);
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function movedFor(pathname: string): MovedHint | null {
  const path = unversioned(pathname);
  for (const [plugin, feature] of Object.entries(MOVED)) {
    if (feature.paths.some((prefix) => covers(prefix, path))) return hintFor(plugin, feature);
  }
  return null;
}

export function movedTool(name: string): MovedHint | null {
  for (const [plugin, feature] of Object.entries(MOVED)) {
    if (feature.tools?.includes(name)) return hintFor(plugin, feature);
  }
  return null;
}

const MOVED_SWITCH_ON = 'oracle_plugin_set { name: "<plugin>", enabled: true }, or the Studio Plugins page';

/**
 * Where the plugin of a moved tool stands on the server that was asked (src/mcp/moved-tool.ts reads it): no folder for it,
 * a folder that is switched off, or installed and on with the tool still not served. `but` finishes that last sentence.
 */
export type MovedPluginState = { is: 'absent' } | { is: 'off' } | { is: 'on'; but: string };

/** The sentence an MCP client reads when it calls a moved tool that is not served: it says which of the three it is (#3157). */
export function movedToolMessage(hint: MovedHint, tool: string, state: MovedPluginState): string {
  const head = `Error: Tool "${tool}" moved to plugin "${hint.plugin}" (${hint.repo})`;
  if (state.is === 'off') return `${head}, which is installed but switched off. Switch it on: ${MOVED_SWITCH_ON.replace('<plugin>', hint.plugin)}`;
  if (state.is === 'on') return `${head}, which is installed and on, but ${state.but}`;
  return `${head}, which is not installed. Install it: ${hint.install}`;
}

/** Test seam: run `fn` with `entries` as the whole table, then put the real table back. */
export async function withMoved<T>(entries: Record<string, MovedFeature>, fn: () => T | Promise<T>): Promise<T> {
  const saved = { ...MOVED };
  for (const key of Object.keys(MOVED)) delete MOVED[key];
  Object.assign(MOVED, entries);
  try { return await fn(); } finally {
    for (const key of Object.keys(MOVED)) delete MOVED[key];
    Object.assign(MOVED, saved);
  }
}
