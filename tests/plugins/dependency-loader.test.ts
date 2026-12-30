/** Dependencies through the real loader (#3162): a degraded plugin mounts nothing, runs no init, and says why. */
import { afterAll, afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setUnifiedDependencyView } from '@/plugins/dependency-external.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { pluginDir } from './_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-dep-loader-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
afterEach(() => setUnifiedDependencyView(null));

let n = 0;
const fresh = () => { const dir = join(tmp, `case-${++n}`); return { dir, log: join(dir, 'init.log') }; };
const entry = (log: string, extra = '') => `
  import { appendFileSync } from 'node:fs';
  export function init(ctx) { appendFileSync(${JSON.stringify(log)}, ctx.plugin + '\\n'); ${extra} return { ok: true }; }
  export function go(ctx) { return { ok: true, body: { from: ctx.plugin } }; }
`;
const surfaces = (name: string) => ({
  lifecycle: { init: 'init' },
  mcpTools: [{ name: `${name}_go`, description: 't', inputSchema: {}, handler: 'go' }],
  apiRoutes: [{ path: `/api/${name}`, methods: ['GET'], handler: 'go', masterOnly: false }],
  menu: [{ label: name, path: `/${name}`, section: 'workspace' }],
});
const inits = (log: string) => { try { return readFileSync(log, 'utf8').trim().split('\n'); } catch { return []; } };

describe('a plugin that depends on a core built-in (zz-views -> viz-data)', () => {
  test('loads clean: no warning, status ok, its surfaces mounted', async () => {
    const { dir, log } = fresh();
    pluginDir(dir, 'zz-views', { depends: ['viz-data'], ...surfaces('views') }, entry(log));
    const warnings: string[] = [];
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: (m) => warnings.push(m) });
    await runtime.init();
    expect(warnings).toEqual([]);
    expect(runtime.pluginStatuses()).toEqual([{ name: 'zz-views', status: 'ok' }]);
    expect(runtime.mcpTools.map((t) => t.name)).toEqual(['views_go']);
    expect(runtime.routes).toHaveLength(1);
    expect(inits(log)).toEqual(['zz-views']);
  });
});

describe('a plugin that cannot have what it needs', () => {
  test('missing dependency: degraded, mounts nothing, init never runs, the registry says why', async () => {
    const { dir, log } = fresh();
    pluginDir(dir, 'app', { depends: ['ghost'], ...surfaces('app') }, entry(log));
    pluginDir(dir, 'free', { ...surfaces('free') }, entry(log));
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    await runtime.init();
    const app = runtime.pluginStatuses().find((s) => s.name === 'app')!;
    expect(app.status).toBe('degraded');
    expect(app.error).toContain('missing dependency "ghost"');
    expect(runtime.mcpTools.map((t) => t.name)).toEqual(['free_go']);
    expect(runtime.menu.map((m) => m.plugin)).toEqual(['free']);
    expect(runtime.routes).toHaveLength(1);
    expect(inits(log)).toEqual(['free']);
    expect(await runtime.callMcpTool('app_go')).toEqual({ ok: false, error: 'MCP tool not found: app_go' });
    const entryOf = runtime.pluginRegistry().find((p) => p.name === 'app')!;
    expect(entryOf).toMatchObject({ status: 'degraded', depends: ['ghost'], dependents: [] });
    expect(entryOf.error).toContain('missing dependency');
  });

  test('out of range, then transitive: the dependent of the degraded plugin is degraded too; the dependency keeps running', async () => {
    const { dir, log } = fresh();
    pluginDir(dir, 'lib', { version: '26.12.8-alpha.1437', ...surfaces('lib') }, entry(log));
    pluginDir(dir, 'mid', { depends: { lib: '>=26.12.9' }, ...surfaces('mid') }, entry(log));
    pluginDir(dir, 'top', { depends: ['mid'], ...surfaces('top') }, entry(log));
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    await runtime.init();
    const status = Object.fromEntries(runtime.pluginStatuses().map((s) => [s.name, s]));
    expect(status.lib.status).toBe('ok');
    expect(status.mid.error).toBe('needs lib >=26.12.9, but lib is 26.12.8-alpha.1437');
    expect(status.top.error).toBe(`dependency "mid" is degraded: ${status.mid.error}`);
    expect(runtime.mcpTools.map((t) => t.name)).toEqual(['lib_go']);
    expect(inits(log)).toEqual(['lib']);
    const registry = Object.fromEntries(runtime.pluginRegistry().map((p) => [p.name, p]));
    expect(registry.lib.dependents).toEqual(['mid']);
    expect(registry.mid).toMatchObject({ depends: ['lib'], dependRanges: { lib: '>=26.12.9' }, dependents: ['top'] });
  });

  test('a cycle: both are refused and neither initialises', async () => {
    const { dir, log } = fresh();
    pluginDir(dir, 'a', { depends: ['b'], ...surfaces('a') }, entry(log));
    pluginDir(dir, 'b', { depends: ['a'], ...surfaces('b') }, entry(log));
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    await runtime.init();
    expect(runtime.pluginStatuses().map((s) => [s.name, s.status])).toEqual([['b', 'degraded'], ['a', 'degraded']]);
    expect(runtime.pluginStatuses().every((s) => s.error?.startsWith('dependency cycle:'))).toBe(true);
    expect(runtime.mcpTools).toEqual([]);
    expect(inits(log)).toEqual([]);
  });

  test('an installed plugin that is off (the catalog view): degraded with "is off"', async () => {
    const { dir, log } = fresh();
    pluginDir(dir, 'app', { depends: ['lib'], ...surfaces('app') }, entry(log));
    setUnifiedDependencyView(() => (name) => (name === 'lib' ? { version: '1.0.0', enabled: false, why: 'turned off' } : undefined));
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(runtime.pluginStatuses()).toEqual([{ name: 'app', status: 'degraded', error: 'dependency "lib" is off (turned off)' }]);
  });

  test('the dependency is installed after the first load: reload brings the dependent up', async () => {
    const { dir, log } = fresh();
    pluginDir(dir, 'app', { depends: ['lib'], ...surfaces('app') }, entry(log));
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    await runtime.init();
    expect(runtime.mcpTools).toEqual([]);
    pluginDir(dir, 'lib', { ...surfaces('lib') }, entry(log));
    await runtime.reload();
    expect(runtime.pluginStatuses().map((s) => s.status)).toEqual(['ok', 'ok']);
    expect(runtime.mcpTools.map((t) => t.name).sort()).toEqual(['app_go', 'lib_go']);
    expect(inits(log)).toEqual(['lib', 'app']);
  });
});

describe('a dependency that fails while starting', () => {
  test('its dependents are degraded and not initialised; their already built tool answers 503 with the reason', async () => {
    const { dir, log } = fresh();
    pluginDir(dir, 'lib', { ...surfaces('lib') }, entry(log, "throw new Error('lib boom');"));
    pluginDir(dir, 'app', { depends: ['lib'], ...surfaces('app') }, entry(log));
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    await runtime.init();
    const status = Object.fromEntries(runtime.pluginStatuses().map((s) => [s.name, s]));
    expect(status.lib.status).toBe('degraded');
    expect(status.app.status).toBe('degraded');
    expect(status.app.error).toContain('dependency "lib" is degraded');
    expect(inits(log)).toEqual(['lib']);
    const called = await runtime.callMcpTool('app_go') as { ok: boolean; status: number; error: string };
    expect([called.ok, called.status]).toEqual([false, 503]);
    expect(called.error).toContain('dependency "lib" is degraded');
  });
});
