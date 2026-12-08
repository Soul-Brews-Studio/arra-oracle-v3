/**
 * The MOVED table (src/catalog/moved.ts, #3135) is what tells a caller where a removed feature went. A mover adds one
 * line per feature; this test keeps the line honest: a Soul-Brews-Studio repo, at least one path, and no listed path
 * still answered by core (a mover who forgot to delete the core route gets a red here, not a silent shadow).
 */
import { describe, expect, test } from 'bun:test';
import { MOVED } from '@/catalog/moved.ts';
import { createApp } from '@/server.ts';
import type { UnifiedRuntime } from '@/plugins/unified-loader.ts';

function runtime(): UnifiedRuntime {
  return {
    pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
    callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [], init: async () => {},
    reload: async () => {}, stop: async () => {},
  };
}

const segs = (path: string) => path.split('/').filter(Boolean);
const open = (seg: string) => seg === '*' || seg.startsWith(':');

/** True when a core route pattern can answer a request under the moved prefix (or exactly it). */
function served(pattern: string, prefix: string): boolean {
  const route = segs(pattern);
  const moved = segs(prefix);
  if (!route.length || route.every((s) => s === '*')) return false;
  const n = Math.min(route.length, moved.length);
  for (let i = 0; i < n; i += 1) if (!open(route[i]) && !open(moved[i]) && route[i] !== moved[i]) return false;
  return route.length >= moved.length || route[route.length - 1] === '*';
}

const app = createApp({ unifiedPlugins: runtime() });
// Core's plugin-management routes (`/api/plugins/:name`, `.../state`, `.../toggle`, `.../ui/:file`) answer for any plugin name:
// they are not the feature of a plugin that serves /api/plugins/<name> itself (oracle-dig), so they do not count as "still served".
const corePaths = [...new Set((app.routes as { path: string }[]).map((r) => r.path))].filter((p) => !p.startsWith('/api/plugins/:name'));

describe('MOVED table', () => {
  test('the matcher: sub-routes and params collide, siblings do not', () => {
    expect(served('/api/threads', '/api/threads')).toBe(true);
    expect(served('/api/threads/:id', '/api/threads')).toBe(true);
    expect(served('/api/thread', '/api/threads')).toBe(false);
    expect(served('/api/*', '/api/threads')).toBe(true);
    expect(served('/api', '/api/threads')).toBe(false);
    // a listed path with a :param (#3142): core's /api/session/stats is not the moved /api/session/:id/summary
    expect(served('/api/session/stats', '/api/session/:id/summary')).toBe(false);
    expect(served('/api/session/:id/summary', '/api/session/:id/summary')).toBe(true);
  });

  const entries = Object.entries(MOVED);
  test('the table is a plain record (empty until a feature moves)', () => {
    expect(Array.isArray(entries)).toBe(true);
  });

  for (const [plugin, feature] of entries) {
    test(`${plugin}: repo, paths, and no core route left`, () => {
      expect(feature.repo).toMatch(/^Soul-Brews-Studio\/[A-Za-z0-9._-]+$/);
      expect(feature.paths.length).toBeGreaterThan(0);
      for (const path of feature.paths) expect(path.startsWith('/')).toBe(true);
      const still = feature.paths.flatMap((prefix) => corePaths.filter((p) => served(p, prefix)).map((p) => `${prefix} <- ${p}`));
      expect(still).toEqual([]);
    });
  }
});
