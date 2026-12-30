/**
 * Nat 2026-12-08: "make sure can control over mcp". Every route of the memory tiers has an MCP tool in the REST map,
 * and every tier tool maps to routes that exist. Add a route without its tool (or the reverse) and this goes red.
 */
import { expect, test } from 'bun:test';
import { ROUTES } from '@/routes/tiers/routes.gen.ts';
import { mcpTools } from '@/tools/mcp-manifest.ts';
import { mcpRestMap, type McpRestMapEntry } from '@/tools/mcp-rest-map.ts';
import { proxyRequestForTool } from '@/mcp/http-proxy.ts';

const TIER_TOOLS = ['oracle_tiers', 'oracle_tier_docs', 'oracle_tier_set', 'oracle_tier_move', 'oracle_tier_resolve', 'oracle_tier_usage'];
const norm = (method: string, path: string) => `${method} ${path.replace(/:[A-Za-z]+/g, ':_').replace(/\/+$/, '')}`;

/** Every METHOD path a tool can reach: its main route, its path variants (same method) and its variants. */
function reach(entry: McpRestMapEntry): string[] {
  if (!entry.remoteable) return [];
  return [
    norm(entry.method, entry.path),
    ...(entry.pathVariants ?? []).map((p) => norm(entry.method, p)),
    ...(entry.variants ?? []).map((v) => norm(v.method, v.path)),
  ];
}

const routeSet = ROUTES.map((r) => norm(r.spec.split(' ')[0], r.spec.split(' ')[1]));
const entries = mcpRestMap.filter((e) => TIER_TOOLS.includes(e.name));

test('the tier tools are in the manifest, remoteable, and in the knowledge group (so config can switch them off)', async () => {
  expect(entries.map((e) => e.name).sort()).toEqual([...TIER_TOOLS].sort());
  expect(entries.every((e) => e.remoteable)).toBe(true);
  const manifest = mcpTools.filter((t) => TIER_TOOLS.includes(t.name));
  expect(manifest.map((t) => t.name).sort()).toEqual([...TIER_TOOLS].sort());
  const { TOOL_GROUPS } = await import('@/config/tool-groups-core.ts');
  for (const name of TIER_TOOLS) expect(TOOL_GROUPS.knowledge as readonly string[]).toContain(name);
});

// The one route behind the tier-made tools (#3432): generated from the tier list, so not in the REST map (src/mcp/tier-tools.ts).
const GENERATED = 'POST /api/tiers/tool/:_';

test('every route in src/routes/tiers/ is reachable from a tier tool', () => {
  const reachable = new Set([...entries.flatMap(reach), GENERATED]);
  const orphan = routeSet.filter((r) => !reachable.has(r));
  expect(orphan).toEqual([]);
});

test('every route a tier tool calls exists in src/routes/tiers/', () => {
  const missing = entries.flatMap(reach).filter((r) => !routeSet.includes(r));
  expect(missing).toEqual([]);
});

test('the route list is what the checks above read: the eight routes of the SPEC (usage added for observability) and the one of the tier-made tools', () => {
  expect([...routeSet].sort()).toEqual([
    'GET /api/tiers', 'GET /api/tiers/:_/docs', 'GET /api/tiers/counts', 'GET /api/tiers/usage', 'PATCH /api/tiers/:_',
    'POST /api/tiers/move', 'POST /api/tiers/resolve', 'PUT /api/tiers', GENERATED,
  ].sort());
});

test('the remote proxy turns each tool call into the request the route expects', () => {
  const req = (tool: string, args: Record<string, unknown>) => proxyRequestForTool(tool, args);
  expect(req('oracle_tiers', {})).toMatchObject({ method: 'GET', path: '/api/tiers', query: { counts: 'true' } });
  expect(req('oracle_tier_docs', { tier: 'superseded', q: 'x', sort: 'title', limit: 5, offset: 10 }))
    .toMatchObject({ method: 'GET', path: '/api/tiers/superseded/docs', query: { q: 'x', sort: 'title', limit: '5', offset: '10' } });
  expect(req('oracle_tier_set', { key: 'retro', label: 'R', order: 0 })).toMatchObject({ method: 'PATCH', path: '/api/tiers/retro', body: { label: 'R', order: 0 } });
  expect(req('oracle_tier_set', { key: 'retro', remove: true })).toMatchObject({ method: 'PATCH', path: '/api/tiers/retro', body: { remove: true } });
  expect(req('oracle_tier_set', { tiers: [{ key: 'a' }] })).toMatchObject({ method: 'PUT', path: '/api/tiers', body: { tiers: [{ key: 'a' }] } });
  expect(req('oracle_tier_set', { views: { superseded: { enabled: false } } })).toMatchObject({ method: 'PUT', path: '/api/tiers' });
  expect(req('oracle_tier_move', { source_file: 'a.md', tier: 'retro' })).toMatchObject({ method: 'POST', path: '/api/tiers/move', body: { source_file: 'a.md', tier: 'retro' } });
  expect(req('oracle_tier_resolve', { dry_run: false })).toMatchObject({ method: 'POST', path: '/api/tiers/resolve', body: { dry_run: false } });
  // oracle_search: tier (a list travels comma-joined) and sort
  expect(req('oracle_search', { query: 'q', tier: ['resonance', 'retro'], sort: 'tier' })).toMatchObject({ query: { q: 'q', tier: 'resonance,retro', sort: 'tier' } });
  expect(req('oracle_search', { query: 'q', tier: 'dream' })?.query.tier).toBe('dream');
});
