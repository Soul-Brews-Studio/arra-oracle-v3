// #3157: `remote` on an mcpTools entry is an optional boolean.
import { expect, test } from 'bun:test';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';

const manifest = (remote: unknown) => ({
  name: 'zzremote', version: '1.0.0', entry: './index.ts',
  mcpTools: [{ name: 'zz_tool', description: 'd', inputSchema: {}, handler: 'h', remote }],
});

test('remote: false and remote: true load; the flag reaches the normalized tool', () => {
  expect(normalizeUnifiedPluginManifest(manifest(false)).mcpTools[0]?.remote).toBe(false);
  expect(normalizeUnifiedPluginManifest(manifest(true)).mcpTools[0]?.remote).toBe(true);
  expect(normalizeUnifiedPluginManifest(manifest(undefined)).mcpTools[0]?.remote).toBeUndefined();
});

test('a non-boolean remote is refused, naming the field', () => {
  expect(() => normalizeUnifiedPluginManifest(manifest('no'))).toThrow('mcpTools.zz_tool.remote must be a boolean');
});
