/** oracle_plugin_index: one MCP tool, four actions, the same rules as /api/plugins/indexes; a token value is never accepted. */
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TOOL_GROUPS } from '@/config/tool-groups-core.ts';
import { mcpToolByName } from '@/tools/mcp-manifest.ts';
import { mcpRestMapByName } from '@/tools/mcp-rest-map.ts';
import { handlePluginIndex } from '@/tools/plugin-index.ts';
import type { ToolResponse } from '@/tools/types.ts';

const dir = mkdtempSync(join(tmpdir(), 'arra-plugin-index-tool-'));
const before = { index: process.env.ORACLE_PLUGIN_INDEX, data: process.env.ORACLE_DATA_DIR };
process.env.ORACLE_DATA_DIR = dir;
delete process.env.ORACLE_PLUGIN_INDEX;
afterAll(() => {
  if (before.index === undefined) delete process.env.ORACLE_PLUGIN_INDEX; else process.env.ORACLE_PLUGIN_INDEX = before.index;
  if (before.data === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = before.data;
  rmSync(dir, { recursive: true, force: true });
});
const body = (response: ToolResponse) => JSON.parse(response.content[0].text);

test('listed in the knowledge group, a writer, and mapped to one POST for HTTP-proxy mode', () => {
  expect(mcpToolByName.get('oracle_plugin_index')?.readOnly).toBe(false);
  expect(TOOL_GROUPS.knowledge).toContain('oracle_plugin_index');
  expect(mcpRestMapByName.get('oracle_plugin_index')).toMatchObject({ method: 'POST', path: '/api/plugins/indexes/action', body: 'args' });
  expect(mcpToolByName.get('oracle_plugin_index')?.description).toContain('never accepted');
});

test('add, list, default, remove round trip', async () => {
  const added = await handlePluginIndex({ action: 'add', name: 'fleet', url: 'http://127.0.0.1:9/index.json', tokenEnv: 'ARRA_PLUGIN_INDEX_TOKEN_TOOL' });
  expect(added.isError).toBeUndefined();
  expect(body(added)).toMatchObject({ ok: true, name: 'fleet', private: true });
  expect(JSON.parse(readFileSync(join(dir, 'plugin-indexes.json'), 'utf8')).indexes[0].tokenEnv).toBe('ARRA_PLUGIN_INDEX_TOKEN_TOOL');

  expect(body(await handlePluginIndex({ action: 'default', include: false }))).toEqual({ ok: true, includeDefault: false });
  const listed = body(await handlePluginIndex({ action: 'list' }));
  expect(listed.includeDefault).toBe(false);
  expect(listed.indexes).toMatchObject([{ name: 'fleet', source: 'file', private: true, count: 0 }]);
  expect(JSON.stringify(listed.indexes)).not.toContain('ARRA_PLUGIN_INDEX_TOKEN_TOOL');

  expect(body(await handlePluginIndex({ action: 'remove', name: 'fleet' }))).toEqual({ ok: true, name: 'fleet' });
  expect(body(await handlePluginIndex({ action: 'list' })).indexes).toEqual([]);
});

test('mistakes are errors: unknown action, a token field, a missing index', async () => {
  const bad = await handlePluginIndex({ action: 'explode' });
  expect(bad.isError).toBe(true);
  const secret = 'ghp_SECRETVALUE0123456789';
  const leaked = await handlePluginIndex({ action: 'add', name: 'x', url: 'https://a.example/i.json', token: secret });
  expect(leaked.isError).toBe(true);
  expect(leaked.content[0].text).not.toContain(secret);
  expect((await handlePluginIndex({ action: 'remove', name: 'ghost' })).isError).toBe(true);
});
