/** Editing a plugin's code and touching plugin.json: the next call runs the new code, without a restart. */
import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { pluginDir } from '../_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-sdk-bust-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const tool = { mcpTools: [{ name: 'which', description: 't', inputSchema: {}, handler: 'run' }] };

describe('reload picks up edited code', () => {
  test('a changed plugin.json makes the next call run the edited handler file', async () => {
    const dir = pluginDir(tmp, 'edits', tool, 'export function run() { return { ok: true, body: "v1" }; }\n');
    const runtime = await loadUnifiedPlugins({ dirs: [tmp], warn: () => {} });
    expect(await runtime.callMcpTool('which')).toEqual({ ok: true, body: 'v1' });

    writeFileSync(join(dir, 'index.ts'), 'export function run() { return { ok: true, body: "v2" }; }\n');
    expect(await runtime.callMcpTool('which')).toEqual({ ok: true, body: 'v1' }); // nothing told the loader: the module is cached, as before

    const later = new Date(Date.now() + 5000);
    utimesSync(join(dir, 'plugin.json'), later, later); // what the watcher reacts to
    await runtime.reload();
    expect(await runtime.callMcpTool('which')).toEqual({ ok: true, body: 'v2' });
  });
});
