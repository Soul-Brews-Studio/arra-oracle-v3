// A mark that nothing reads would leave a route open that its author closed.
import { expect, test } from 'bun:test';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';

const load = (more: Record<string, unknown>) => () => normalizeUnifiedPluginManifest({ name: 'zz-marks', version: '1.0.0', entry: './index.ts', ...more });
const route = { path: '/api/zz-marks', methods: ['POST'], handler: 'go' };

test('masterOnly at the top, or spelled another way, does not load', () => {
  expect(load({ masterOnly: true, apiRoutes: [route] })).toThrow('at the top of plugin.json does nothing');
  for (const key of ['masteronly', 'MasterOnly', 'master_only', 'master-only']) {
    expect(load({ apiRoutes: [{ ...route, [key]: true }] })).toThrow(`apiRoutes.${key} is not read: it is spelled masterOnly`);
    expect(load({ api: { path: '/api/zz-marks', [key]: true } })).toThrow('spelled masterOnly');
    expect(load({ server: { command: 'bun', [key]: true } })).toThrow('spelled masterOnly');
    expect(load({ proxy: [{ path: '/api/zz-marks', targetEnv: 'ZZ', [key]: true }] })).toThrow('spelled masterOnly');
    expect(load({ mcpTools: [{ name: 'zz_tool', description: 'x', inputSchema: {}, handler: 'go', [key]: true }] })).toThrow('spelled masterOnly');
  }
});

test('where it belongs it loads', () => {
  expect(load({ apiRoutes: [{ ...route, masterOnly: true }], api: { path: '/api/zz-marks/b', masterOnly: true } })().apiRoutes.map(({ masterOnly }) => masterOnly)).toEqual([true, true]);
});
