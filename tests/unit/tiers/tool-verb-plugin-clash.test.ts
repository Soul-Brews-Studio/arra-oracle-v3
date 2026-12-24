// A tier may not take a loaded plugin tool's name (#3432), through the real oracle_tier_set.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, restoreEnv, root } from '@tests/_support/tier-tool-kit.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { handleTierSet } from '@/tools/tiers.ts';

afterAll(restoreEnv);

test('refused with the reason, nothing saved', async () => {
  const plugin = path.join(root, 'plugins', 'probe');
  fs.mkdirSync(plugin, { recursive: true });
  fs.writeFileSync(path.join(plugin, 'index.ts'), 'export const run = () => ({ body: {} });\n');
  fs.writeFileSync(path.join(plugin, 'plugin.json'), JSON.stringify({ name: 'probe', version: '1.0.0', entry: './index.ts', mcpTools: [{ name: 'oracle_probe', description: 'Probe', inputSchema: {}, handler: 'run' }] }));
  await loadUnifiedPlugins({ dirs: [path.join(root, 'plugins')], warn: () => {} });
  const said = await handleTierSet({ key: 'retro', tool: { verb: 'probe', description: 'x' } });
  expect([said.isError, said.content[0].text]).toEqual([true, expect.stringContaining('oracle_probe, which is already a core or plugin tool')]);
  expect(dbMod.getSetting('memory.tiers')).toBeNull();
});
