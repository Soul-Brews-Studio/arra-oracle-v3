/** `provides`: absent = derived from the declared surfaces (embedder key included), an explicit list wins, a bad one is refused. */
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readInstalled } from '@/catalog/installed.ts';
import { KNOWN_PROVIDES, deriveProvides, filterByProvides, providesMatch, providesOf } from '@/plugins/provides.ts';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const base = { name: 'demo', version: '1.0.0', entry: './index.ts' };
const tmp = mkdtempSync(join(tmpdir(), 'arra-provides-'));
afterAll(() => rmSync(tmp, { recursive: true }));

test('a manifest with no provides gets the list derived from its surfaces', () => {
  const manifest = normalizeUnifiedPluginManifest({
    ...base,
    mcpTools: [{ name: 'demo_tool', description: 'd', inputSchema: {}, handler: 'h' }],
    apiRoutes: [{ path: '/api/demo' }],
    cliSubcommands: [{ command: 'demo', help: 'h' }],
    server: { command: 'bun' },
    menu: [{ label: 'Demo', path: '/demo' }],
  });
  expect(providesOf(manifest)).toEqual(['mcp', 'api', 'cli', 'server', 'menu']);
  expect(providesOf(normalizeUnifiedPluginManifest(base))).toEqual([]);
});

test('an explicit list wins over what the surfaces say, and an explicit empty list stays empty', () => {
  const explicit = normalizeUnifiedPluginManifest({ ...base, provides: ['embedder', ' embedder ', 'mcp'], apiRoutes: [{ path: '/api/demo' }] });
  expect(providesOf(explicit)).toEqual(['embedder', 'mcp']);
  expect(providesOf(normalizeUnifiedPluginManifest({ ...base, provides: [], apiRoutes: [{ path: '/api/demo' }] }))).toEqual([]);
});

test('a manifest key named embedder provides embedder, though the type does not declare it; pages give page', () => {
  expect(deriveProvides({ embedder: { endpoint: 'http://127.0.0.1:11434' } })).toEqual(['embedder']);
  expect(deriveProvides({ pages: [{ path: '/x' }], embedder: null })).toEqual(['page']);
  expect(deriveProvides({ mcpTools: [{ enabled: false }] })).toEqual([]);
});

test('provides must be an array of strings', () => {
  expect(() => normalizeUnifiedPluginManifest({ ...base, provides: 'embedder' })).toThrow('provides must be an array of strings');
});

test('an installed plugin dir carries the list: derived, explicit, and the embedder key', () => {
  pluginDir(tmp, 'derived', { apiRoutes: [{ path: '/api/d' }], pages: [{ path: '/d', mjs: 'd.mjs' }] });
  pluginDir(tmp, 'explicit', { provides: ['embedder'], apiRoutes: [{ path: '/api/e' }] });
  pluginDir(tmp, 'embed-key', { embedder: { contract: 1, models: [{ name: 'nomic', dimensions: 768 }] } });
  expect(readInstalled(join(tmp, 'derived'))?.def.provides).toEqual(['page', 'api']);
  expect(readInstalled(join(tmp, 'explicit'))?.def.provides).toEqual(['embedder']);
  expect(readInstalled(join(tmp, 'embed-key'))?.def.provides).toEqual(['embedder']);
});

test('matching is case-insensitive; an empty filter keeps everything', () => {
  const list = [{ provides: ['Embedder'] }, { provides: ['mcp'] }, {}];
  expect(filterByProvides(list, 'embedder')).toEqual([{ provides: ['Embedder'] }]);
  expect(filterByProvides(list, '')).toHaveLength(3);
  expect(providesMatch(undefined, 'mcp')).toBe(false);
});

test('a manifest with vectorEngines provides vector; an empty one does not', () => {
  expect(deriveProvides({ vectorEngines: { qdrant: { endpoint: 'http://local' } } })).toEqual(['vector']);
  expect(deriveProvides({ vectorEngines: [{ name: 'chroma' }], server: { command: 'bun' } })).toEqual(['vector', 'server']);
  expect(deriveProvides({ vectorEngines: {} })).toEqual([]);
  expect(KNOWN_PROVIDES).toContain('vector');
});
