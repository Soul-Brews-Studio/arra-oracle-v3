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
const tool = (name: string) => ({ mcpTools: [{ name, description: 't', inputSchema: {}, handler: 'run' }], apiRoutes: [{ path: `/api/${name}`, handler: 'run' }] });
const run = 'export function run(ctx) { return { ok: true, body: { sdk: ctx.host.sdk.version } }; }\n';

describe('sdk range', () => {
  test('the SDK is 0.3.0', () => { expect(SDK_VERSION).toBe('0.3.0'); });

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
    pluginDir(dir, 'asks-ok', { sdk: '^0.3.0', host: { needs: [] }, ...tool('asks_ok') }, run);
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
    expect(sdkRangeProblem('p', '^0.3.0')).toBeUndefined();
    expect(sdkRangeProblem('p', '^0.2.0')).toContain('asks for SDK ^0.2.0 but this server has 0.3.0'); // below 1.0 a minor bump may break: an older minor is refused
    expect(sdkRangeProblem('p', '>=1.0.0')).toContain('asks for SDK >=1.0.0');
    const dir = join(tmp, 'init');
    pluginDir(dir, 'refused-init', { sdk: '^9.0.0', host: {}, lifecycle: { init: 'boot' } }, 'export function boot() { globalThis.__refusedInitRan = true; }\n');
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    await runtime.init();
    expect((globalThis as { __refusedInitRan?: boolean }).__refusedInitRan).toBeUndefined();
    expect(runtime.pluginStatuses()[0].status).toBe('degraded');
  });
});
