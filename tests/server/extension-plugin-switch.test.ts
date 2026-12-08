// A built-in plugin that owns server extensions takes them with it when it is switched off: the catalog entry's `extensions` field
// is the link (compare `sessions`, `export`). `memory-tiers` had none, so turning the plugin off hid its pages and left /api/memory/*
// mounted and the sleep worker running. Plugin state is saved in a temp data dir, never the real database.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'arra-ext-switch-'));
const saved = { data: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
process.env.ORACLE_DATA_DIR = dir;
process.env.ORACLE_DB_PATH = join(dir, 'oracle.db');
const { BUILTIN_EXTENSIONS, setExtensionsForTests } = await import('@/extensions/index.ts');
const { createExtensionRegistry } = await import('@/extensions/registry.ts');
const { extensionSwitch } = await import('@/catalog/catalog.ts');
const { BUILTIN_PLUGINS } = await import('@/catalog/builtin.ts');
const { savePluginChoice } = await import('@/catalog/state.ts');
const { createApp } = await import('@/server.ts');

const runtime = () => ({ pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
  callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
  init: async () => {}, reload: async () => {}, stop: async () => {} }) as any;
afterAll(() => {
  setExtensionsForTests(null);
  for (const [k, v] of [['ORACLE_DATA_DIR', saved.data], ['ORACLE_DB_PATH', saved.db]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  rmSync(dir, { recursive: true, force: true });
});

const mounted = () => {
  setExtensionsForTests(createExtensionRegistry(BUILTIN_EXTENSIONS, {}, { warn: () => {} }, extensionSwitch()));
  return new Set(createApp({ unifiedPlugins: runtime() }).routes.map((r: any) => `${r.method} ${r.path}`));
};

test('the memory-tiers entry names the two extensions it owns', () => {
  expect(BUILTIN_PLUGINS.find((p) => p.name === 'memory-tiers')?.extensions).toEqual(['memory', 'memory-consolidation']);
});

test('on: /api/memory/stats is mounted; plugin off: it is gone, /api/health stays, and the sleep worker has no extension to start it', () => {
  const on = mounted();
  expect(on.has('GET /api/memory/stats')).toBe(true);
  savePluginChoice('memory-tiers', { enabled: false });
  const off = mounted();
  expect(off.has('GET /api/memory/stats')).toBe(false);
  expect([...off].some((p) => p.includes('/api/memory/'))).toBe(false);
  expect(off.has('GET /api/health')).toBe(true);
  const registry = createExtensionRegistry(BUILTIN_EXTENSIONS, {}, { warn: () => {} }, extensionSwitch());
  const states = Object.fromEntries(registry.states().map((s) => [s.name, s.state]));
  expect([states.memory, states['memory-consolidation']]).toEqual(['off', 'off']);
  savePluginChoice('memory-tiers', { enabled: true });
  expect(mounted().has('GET /api/memory/stats')).toBe(true);
});
