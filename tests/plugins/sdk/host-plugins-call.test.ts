/** host.plugins.call reaches a plugin named in `depends`, and nothing else. */
import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { pluginDir } from '../_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-sdk-call-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const lib = 'export function double(ctx) { return { ok: true, body: { twice: ctx.body.n * 2, source: ctx.source, caller: ctx.plugin } }; }\n';
const caller = (target: string) => `export async function go(ctx) { try { return { ok: true, body: await ctx.host.plugins.call('${target}', 'double', { n: 21 }) }; } catch (e) { return { ok: false, error: e.message }; } }\n`;
const tool = { mcpTools: [{ name: 'go', description: 't', inputSchema: {}, handler: 'go' }] };

describe('host.plugins.call', () => {
  test('a dependency answers, with source "plugin"', async () => {
    const dir = join(tmp, 'ok');
    pluginDir(dir, 'lib', {}, lib);
    pluginDir(dir, 'user', { depends: ['lib'], host: { needs: ['plugins'] }, ...tool }, caller('lib'));
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(await runtime.callMcpTool('go')).toEqual({ ok: true, body: { ok: true, body: { twice: 42, source: 'plugin', caller: 'lib' } } });
  });

  test('a plugin that is not in depends is refused, even though it is loaded', async () => {
    const dir = join(tmp, 'refused');
    pluginDir(dir, 'lib', {}, lib);
    pluginDir(dir, 'user', { host: { needs: ['plugins'] }, ...tool }, caller('lib'));
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(await runtime.callMcpTool('go')).toEqual({ ok: false, error: 'plugin user can only call a plugin named in its "depends" (lib is not)' });
  });

  test('a plugin whose dependency is not there is degraded (#3162), so it has no tool to call; without `plugins` in needs there is no host.plugins', async () => {
    const dir = join(tmp, 'missing');
    pluginDir(dir, 'user', { depends: ['ghost'], host: { needs: ['plugins'] }, ...tool }, caller('ghost'));
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(await runtime.callMcpTool('go')).toEqual({ ok: false, error: 'MCP tool not found: go' });
    const [status] = runtime.pluginStatuses();
    expect([status.name, status.status]).toEqual(['user', 'degraded']);
    expect(status.error).toContain('missing dependency "ghost"');
    const dir2 = join(tmp, 'noneeds');
    pluginDir(dir2, 'lib', {}, lib);
    pluginDir(dir2, 'user2', { depends: ['lib'], host: { needs: [] }, mcpTools: [{ name: 'go2', description: 't', inputSchema: {}, handler: 'go' }] }, caller('lib'));
    const runtime2 = await loadUnifiedPlugins({ dirs: [dir2], warn: () => {} });
    const out = await runtime2.callMcpTool('go2') as { ok: boolean; error: string };
    expect(out.ok).toBe(false);
    expect(out.error).toContain('ctx.host.plugins.call');
  });
});
