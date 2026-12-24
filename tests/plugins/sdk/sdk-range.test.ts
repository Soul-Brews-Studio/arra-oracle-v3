/** The manifest `sdk` range is enforced for a plugin that uses the host; a plugin that does not stays as it was. */
import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { SDK_VERSION, sdkRangeProblem } from '@/plugins/sdk/version.ts';
import { pluginDir } from '../_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-sdk-range-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const tool = (name: string) => ({ mcpTools: [{ name, description: 't', inputSchema: {}, handler: 'run' }], apiRoutes: [{ path: `/api/${name}`, handler: 'run', masterOnly: false }] });
const run = 'export function run(ctx) { return { ok: true, body: { sdk: ctx.host.sdk.version } }; }\n';

describe('sdk range', () => {
  test('the SDK is 0.3.0', () => { expect(SDK_VERSION).toBe('0.3.0'); });

  test('additive members are patches: every pin in the wild (^0.2.0 federation, oracle-dig, canvas, watcher, fleet-log; ^0.2.1 feed) still fits', () => {
    for (const range of ['^0.2.0', '^0.2.1', '^0.2.2', '^0.2.3', '^0.2.4', '^0.2.5', '^0.2.6', '^0.2.7', '^0.2.8', '^0.2.9']) expect(sdkRangeProblem('p', range)).toBeUndefined();
    for (const range of ['~0.2.0', '>=0.2.0 <0.3.0']) expect(sdkRangeProblem('p', range)).toContain('asks for SDK'); // only a caret ^0.2.N is carried over
  });

  test('0.2.3 names what it added, so a plugin can ask host.sdk.has(...) and pin ^0.2.3', async () => {
    const { SDK_FEATURES } = await import('@/plugins/sdk/version.ts');
    for (const feature of ['learnIdentity', 'rawBody', 'vectorQueryById']) expect(SDK_FEATURES).toContain(feature);
    const dir = join(tmp, 'pin-023');
    pluginDir(dir, 'pin-023', { sdk: '^0.2.3', host: { needs: ['documents.learn'] }, ...tool('pin_023') }, run);
    expect((await loadUnifiedPlugins({ dirs: [dir], warn: () => {} })).pluginStatuses()).toEqual([{ name: 'pin-023', status: 'ok' }]);
  });

  test('0.2.4 names what it added, so a plugin can ask host.sdk.has(...) and pin ^0.2.4', async () => {
    const { SDK_FEATURES } = await import('@/plugins/sdk/version.ts');
    expect(SDK_FEATURES).toContain('indexingQueue');
    const dir = join(tmp, 'pin-024');
    pluginDir(dir, 'pin-024', { sdk: '^0.2.4', host: { needs: ['indexing', 'vector'], write: ['indexing', 'vector'] }, ...tool('pin_024') }, run);
    expect((await loadUnifiedPlugins({ dirs: [dir], warn: () => {} })).pluginStatuses()).toEqual([{ name: 'pin-024', status: 'ok' }]);
  });

  test('0.2.5 names what it added: `health` is a need, so host.sdk.has(\'health\') and a plugin pinning ^0.2.5 loads', async () => {
    const { SDK_FEATURES, NEEDS } = await import('@/plugins/sdk/version.ts');
    expect(NEEDS).toContain('health');
    expect(SDK_FEATURES).toContain('health');
    const dir = join(tmp, 'pin-025');
    pluginDir(dir, 'pin-025', { sdk: '^0.2.5', host: { needs: ['health'] }, ...tool('pin_025') }, run);
    expect((await loadUnifiedPlugins({ dirs: [dir], warn: () => {} })).pluginStatuses()).toEqual([{ name: 'pin-025', status: 'ok' }]);
  });

  test('0.2.6 names what it added: `i18n` is a need, so host.sdk.has(\'i18n\') and a plugin pinning ^0.2.6 loads', async () => {
    const { SDK_FEATURES, NEEDS } = await import('@/plugins/sdk/version.ts');
    expect(NEEDS).toContain('i18n');
    expect(SDK_FEATURES).toContain('i18n');
    const dir = join(tmp, 'pin-026');
    pluginDir(dir, 'pin-026', { sdk: '^0.2.6', host: { needs: ['i18n'] }, ...tool('pin_026') }, run);
    expect((await loadUnifiedPlugins({ dirs: [dir], warn: () => {} })).pluginStatuses()).toEqual([{ name: 'pin-026', status: 'ok' }]);
  });

  test('a pin above this server is refused: ^0.2.10 (a member this server lacks) and ^0.3.1', async () => {
    expect(sdkRangeProblem('p', '^0.2.10')).toContain('asks for SDK ^0.2.10 but this server has 0.3.0');
    expect(sdkRangeProblem('p', '^0.3.1')).toContain('asks for SDK ^0.3.1 but this server has 0.3.0');
    const dir = join(tmp, 'newer-patch');
    pluginDir(dir, 'asks-029', { sdk: '^0.2.10', host: { needs: [] }, ...tool('asks_029') }, run);
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(runtime.pluginStatuses()).toEqual([{ name: 'asks-029', status: 'degraded', error: 'plugin "asks-029" asks for SDK ^0.2.10 but this server has 0.3.0' }]);
  });

  test('the plugins that use the members this release added load on ^0.2.2 and ^0.2.1, ^0.2.0 needing only what 0.2.0 had', async () => {
    const dir = join(tmp, 'pins');
    pluginDir(dir, 'pin-020', { sdk: '^0.2.0', host: { needs: ['db', 'documents.search'] }, ...tool('pin_020') }, run);
    pluginDir(dir, 'pin-021', { sdk: '^0.2.1', host: { needs: ['auth'] }, ...tool('pin_021') }, run);
    pluginDir(dir, 'pin-022', { sdk: '^0.2.2', host: { needs: ['vector', 'audit', 'documents.index'], write: ['vector'] }, ...tool('pin_022') }, run);
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(runtime.pluginStatuses().map((s) => `${s.name}:${s.status}`).sort()).toEqual(['pin-020:ok', 'pin-021:ok', 'pin-022:ok']);
  });

  test('^9.0.0 with a host block: warned with both versions, degraded, never run', async () => {
    const dir = join(tmp, 'newer');
    pluginDir(dir, 'asks-newer', { sdk: '^9.0.0', host: { needs: ['db'] }, ...tool('asks_newer') }, run);
    const warnings: string[] = [];
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: (m) => warnings.push(m) });

    expect(warnings.join('\n')).toContain('asks for SDK ^9.0.0 but this server has 0.3.0');
    expect(runtime.pluginStatuses()).toEqual([{ name: 'asks-newer', status: 'degraded', error: 'plugin "asks-newer" asks for SDK ^9.0.0 but this server has 0.3.0' }]);
    expect(runtime.pluginRegistry()[0]).toMatchObject({ status: 'degraded', error: expect.stringContaining('^9.0.0') });
    expect(runtime.mcpTools).toEqual([]);
    expect(runtime.routes).toEqual([]);
    expect(await runtime.callMcpTool('asks_newer')).toEqual({ ok: false, error: 'MCP tool not found: asks_newer' });
  });

  test('a satisfied range runs; so does a plugin with no sdk at all', async () => {
    const dir = join(tmp, 'fine');
    pluginDir(dir, 'asks-ok', { sdk: '^0.2.0', host: { needs: [] }, ...tool('asks_ok') }, run);
    pluginDir(dir, 'asks-none', { ...tool('asks_none'), host: { needs: [] } }, run);
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(runtime.pluginStatuses().map((s) => s.status)).toEqual(['ok', 'ok']);
    expect(await runtime.callMcpTool('asks_ok')).toEqual({ ok: true, body: { sdk: '0.3.0' } });
  });

  test('a plugin written before the SDK (no host block) keeps loading whatever its sdk says: the maw plugins say ^1.0.0', async () => {
    const dir = join(tmp, 'legacy');
    pluginDir(dir, 'legacy-maw', { sdk: '^1.0.0', ...tool('legacy_maw') }, run);
    const warnings: string[] = [];
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: (m) => warnings.push(m) });
    expect(warnings).toEqual([]);
    expect(runtime.pluginStatuses()).toEqual([{ name: 'legacy-maw', status: 'ok' }]);
    expect(await runtime.callMcpTool('legacy_maw')).toEqual({ ok: true, body: { sdk: '0.3.0' } });
  });

  test('a host.needs the SDK does not have: degraded, named', async () => {
    const dir = join(tmp, 'needs');
    pluginDir(dir, 'needs-more', { host: { needs: ['db', 'teleport'] }, ...tool('needs_more') }, run);
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(runtime.pluginStatuses()).toEqual([{ name: 'needs-more', status: 'degraded', error: 'plugin "needs-more" needs host.teleport, which SDK 0.3.0 does not have' }]);
    expect(runtime.mcpTools).toEqual([]);
  });

  test('a write the SDK does not allow is refused the same way', async () => {
    const dir = join(tmp, 'writes');
    pluginDir(dir, 'writes-more', { host: { needs: ['db'], write: ['documents'] }, ...tool('writes_more') }, run);
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(runtime.pluginStatuses()[0]).toMatchObject({ status: 'degraded', error: expect.stringContaining('host.documents') });
  });

  test('init does not run for a refused plugin', async () => {
    expect(sdkRangeProblem('p', '^0.2.2')).toBeUndefined();
    expect(sdkRangeProblem('p', '>=1.0.0')).toContain('asks for SDK >=1.0.0');
    const dir = join(tmp, 'init');
    pluginDir(dir, 'refused-init', { sdk: '^9.0.0', host: {}, lifecycle: { init: 'boot' } }, 'export function boot() { globalThis.__refusedInitRan = true; }\n');
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    await runtime.init();
    expect((globalThis as { __refusedInitRan?: boolean }).__refusedInitRan).toBeUndefined();
    expect(runtime.pluginStatuses()[0].status).toBe('degraded');
  });
});
