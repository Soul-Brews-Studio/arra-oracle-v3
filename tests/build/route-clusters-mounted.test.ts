/**
 * Every API route cluster must stay mounted in the composed app.
 *
 * `src/server.ts` composes **33** route clusters into `apiModules`. Before this test, the only
 * mount assertions anywhere were four paths in `composition.test.ts` — `/`, `/api/health`,
 * `/api/auth/login`, `/api/menu`. Everything else could be dropped from `apiModules` and no
 * test would notice.
 *
 * That is not hypothetical. It was found in `tests/http/fleet-log/` (since moved out with the feature), where **31 tests
 * passed against a completely unmounted cluster** because they all called
 * `fleetLogRoutes.handle(request)` (fleet-log/routes.gen.ts) — the cluster in isolation. Most route clusters here
 * are tested the same way, which is fine for behaviour and blind to wiring (#2879, #2923).
 *
 * ## Why segments rather than full paths
 *
 * Pinning all 201 `/api` paths would fail on every legitimate route addition and quickly get
 * deleted. The first segment after `/api` is a good proxy for "this cluster is present": adding
 * routes never removes a segment, so the guard only fires when a whole cluster disappears —
 * which is exactly the failure it exists to catch.
 *
 * Same shape as the file-size ratchet beside it: a list that may only shrink deliberately,
 * never by accident.
 *
 * Lives in tests/build/ rather than tests/integration/server-boot/ ON PURPOSE — CI does not run
 * tests/integration/ (it needs docker), and a guard that never runs is worthless. That exclusion
 * is also why composition.test.ts sat red on alpha unnoticed.
 */
import { describe, expect, test } from 'bun:test';
import { createApp } from '@/server.ts';
import type { UnifiedRuntime } from '@/plugins/unified-loader.ts';

/** No plugins: this asserts the CORE clusters, not anything a plugin contributes. */
function runtime(): UnifiedRuntime {
  return {
    pluginCount: 0,
    routes: [],
    mcpTools: [],
    menu: [],
    cliSubcommands: [],
    servers: [],
    callMcpTool: async () => ({}),
    pluginStatuses: () => [],
    pluginRegistry: () => [],
    init: async () => {},
    reload: async () => {},
    stop: async () => {},
  };
}

/**
 * Every `/api/<segment>` present on 2026-07-27, verified identical across repeated boots.
 *
 * Removing an entry is a deliberate act — it means a cluster was intentionally retired, and the
 * commit that does it should say so. `fleet-log` was removed on 2026-12-08 (#3147): the feature is the
 * `fleet-log` plugin now, docs/RETIRED.md has the row and src/catalog/moved.ts the hint. `export` went the same way on 2026-12-08
 * (#3146): `/api/export/*` is the `export` plugin (`arra-export`); without it the path answers the moved hint. `feed` likewise (#3139), `memory` (#3149: /api/memory/* is the memory-tiers plugin's), and `thread` and `threads` (the forum, #3148: the arra-forum plugin's own golden test proves the URLs are served again).
 */
// `watcher` left this list on purpose (#3145): /api/watcher/* is served by the arra-watcher plugin, see tests/plugins/watcher-moved.test.ts.
const REQUIRED_SEGMENTS = [
  'auth', 'capture', 'compare', 'concepts', 'context', 'dashboard', 'doc',
  'docs', 'file', 'gateway', 'graph', 'handoff', 'health',
  'inbox', 'indexer', 'learn', 'list', 'logs', 'map', 'map3d', 'mcp', 'menu',
  'metrics', 'openapi.json', 'oracles', 'plugins', 'read', 'reflect', 'research',
  'search', 'send', 'session', 'sessions', 'settings', 'similar', 'stats', 'supersede',
  'tenants', 'traces', 'v1', 'vault', 'vector', 'verify',
] as const;

function apiSegments(): Set<string> {
  const app = createApp({ unifiedPlugins: runtime() });
  return new Set(
    app.routes
      .map((route) => route.path)
      .filter((path) => path.startsWith('/api'))
      .map((path) => path.split('/')[2] ?? ''),
  );
}

describe('no API cluster silently disappears', () => {
  const mounted = apiSegments();

  for (const segment of REQUIRED_SEGMENTS) {
    test(`/api/${segment} is mounted`, () => {
      expect(mounted.has(segment)).toBe(true);
    });
  }

  test('the composed app still serves a substantial API surface', () => {
    /**
     * A floor rather than an exact count: routes get added often and legitimately, but losing
     * ~a third of them at once is a composition mistake, not a refactor. 201 today.
     */
    const app = createApp({ unifiedPlugins: runtime() });
    const apiRoutes = app.routes.filter((route) => route.path.startsWith('/api'));
    expect(apiRoutes.length).toBeGreaterThanOrEqual(150);
  });
});

describe('the guard can actually fail', () => {
  test('a segment that was never mounted is reported missing', () => {
    // A guard that cannot fail is worse than no guard (#2847).
    expect(apiSegments().has('definitely-not-a-real-cluster')).toBe(false);
  });
});
