/** `timeoutMs` in plugin.json: a route or a tool may run longer than the 5 s default, and nothing else changes. */
import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { validateTimeoutMs } from '@/plugins/sdk/manifest.ts';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';
import { handleWith, pluginDir } from '../_fixtures.ts';
import { FIXTURES } from './_db.ts';

const sleepFor = (ms: number) => ({ method: 'GET', url: `http://local/api/plugins/host-probe/sleep?ms=${ms}` });

describe('handler timeout', () => {
  test('timeoutMs 30000 lets a 6 s handler finish (route and tool), where the 5 s default would not', async () => {
    const runtime = await loadUnifiedPlugins({ dirs: [FIXTURES], warn: () => {} });
    const started = performance.now();
    const [tool, route] = await Promise.all([
      runtime.callMcpTool('host_probe_sleep', { ms: 6000 }),
      (async () => {
        const res = await handleWith(runtime.routes, new Request(sleepFor(6000).url));
        return { status: res.status, body: await res.json() };
      })(),
    ]);
    expect(performance.now() - started).toBeGreaterThanOrEqual(5900);
    expect(tool).toEqual({ ok: true, body: { slept: 6000 } });
    expect(route).toEqual({ status: 200, body: { slept: 6000 } });
  }, 20_000);

  test('the manifest timeoutMs wins over the loader default', async () => {
    const runtime = await loadUnifiedPlugins({ dirs: [FIXTURES], warn: () => {}, timeoutMs: 150 });
    // host_probe_sleep says timeoutMs 30000: that wins over the 150 ms the loader was given, so 400 ms passes.
    expect(await runtime.callMcpTool('host_probe_sleep', { ms: 400 })).toEqual({ ok: true, body: { slept: 400 } });
  });

  test('without timeoutMs a slow handler times out and its signal aborts', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const tmp = mkdtempSync(join(tmpdir(), 'arra-sdk-timeout-'));
    try {
      pluginDir(tmp, 'slow', { mcpTools: [{ name: 'slow_tool', description: 't', inputSchema: {}, handler: 'run' }] },
        'export async function run(ctx) { await new Promise((r) => setTimeout(r, 300)); globalThis.__slowAborted = ctx.signal.aborted; return { ok: true }; }\n');
      const runtime = await loadUnifiedPlugins({ dirs: [tmp], warn: () => {}, timeoutMs: 100 });
      expect(await runtime.callMcpTool('slow_tool')).toEqual({ ok: false, error: 'handler timed out' });
      await Bun.sleep(400);
      expect((globalThis as { __slowAborted?: boolean }).__slowAborted).toBe(true);
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  });

  test('the manifest checks timeoutMs', () => {
    expect(() => validateTimeoutMs(30000, 'x')).not.toThrow();
    expect(() => validateTimeoutMs(undefined, 'x')).not.toThrow();
    for (const bad of [0, -1, 1.5, '30000', 600001, null]) expect(() => validateTimeoutMs(bad, 'x')).toThrow('x must be an integer');
    const base = { name: 'p', version: '1.0.0', entry: './index.ts' };
    expect(() => normalizeUnifiedPluginManifest({ ...base, apiRoutes: [{ path: '/a', timeoutMs: 0 }] })).toThrow('apiRoutes./a.timeoutMs');
    expect(() => normalizeUnifiedPluginManifest({ ...base, mcpTools: [{ name: 't', description: 'd', inputSchema: {}, handler: 'h', timeoutMs: 'x' }] })).toThrow('mcpTools.t.timeoutMs');
  });
});
