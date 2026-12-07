/**
 * oracle_plugins / oracle_plugin_set (Nat 2026-12-07: "make we can config and list over mcp"): list the catalog, turn
 * a plugin on or off, change its settings, reset it. Embedded they call the same /api/plugins/catalog routes
 * in-process; in HTTP-proxy mode mcp-rest-map forwards them there.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { PLUGIN_STATE_SETTING } from '../../src/catalog/state.ts';
import { TOOL_GROUPS } from '../../src/config/tool-groups-core.ts';
import { setSetting } from '../../src/db/index.ts';
import { NAV_SETTING, readNav } from '../../src/menu/nav-store.ts';
import { mcpToolByName } from '../../src/tools/mcp-manifest.ts';
import { mcpRestMapByName } from '../../src/tools/mcp-rest-map.ts';
import { handlePluginSet, handlePlugins } from '../../src/tools/plugins.ts';
import type { ToolResponse } from '../../src/tools/types.ts';

const body = (response: ToolResponse) => JSON.parse(response.content[0].text);
const reset = () => { setSetting(PLUGIN_STATE_SETTING, null); setSetting(NAV_SETTING, null); };
beforeEach(reset);
afterAll(reset);

test('both tools are listed, in the knowledge group, and map to /api/plugins/catalog for HTTP-proxy mode', () => {
  expect(mcpToolByName.get('oracle_plugins')?.readOnly).toBe(true);
  expect(mcpToolByName.get('oracle_plugin_set')?.readOnly).toBe(false);
  expect(mcpRestMapByName.get('oracle_plugins')).toMatchObject({ method: 'GET', path: '/api/plugins/catalog' });
  expect(mcpRestMapByName.get('oracle_plugin_set')).toMatchObject({ method: 'POST', path: '/api/plugins/catalog/:name', body: 'args' });
  expect(TOOL_GROUPS.knowledge).toContain('oracle_plugins');
  expect(TOOL_GROUPS.knowledge).toContain('oracle_plugin_set');
});

test('oracle_plugins lists the catalog, one tier, or one plugin with its settings', async () => {
  const all = body(await handlePlugins({}));
  expect(all.plugins.length).toBeGreaterThan(15);
  expect(all.outline).toContain('map3d [core] on: Every document as a point in 3D');
  const core = body(await handlePlugins({ tier: 'core' }));
  expect(core.plugins.every((p: { tier: string }) => p.tier === 'core')).toBe(true);
  const one = body(await handlePlugins({ name: 'map3d' }));
  expect(one.plugin.config.spread).toMatchObject({ type: 'number', value: 8, minimum: 1, maximum: 40 });
  const missing = await handlePlugins({ name: 'nope' });
  expect(missing.isError).toBe(true);
  expect(body(missing).names).toContain('planets');
});

test('oracle_plugin_set changes a setting that oracle_plugins then reads back', async () => {
  const set = await handlePluginSet({ name: 'map3d', config: { spread: 12 } });
  expect(set.isError).toBeUndefined();
  expect(body(await handlePlugins({ name: 'map3d' })).plugin.config.spread.value).toBe(12);
});

test('oracle_plugin_set turns a plugin off: its tab leaves the header; reset brings it back', async () => {
  const off = body(await handlePluginSet({ name: 'planets', enabled: false }));
  expect(off.plugin).toMatchObject({ name: 'planets', enabled: false });
  expect(readNav().sections.flatMap((s) => s.tabs.map((t) => t.path))).not.toContain('/map?view=planets');
  expect(body(await handlePluginSet({ name: 'planets', reset: true })).plugin.enabled).toBe(true);
  expect(readNav().sections.flatMap((s) => s.tabs.map((t) => t.path))).toContain('/map?view=planets');
});

test('mistakes come back as errors and change nothing', async () => {
  const noName = await handlePluginSet({ enabled: false });
  expect(noName.isError).toBe(true);
  expect(body(noName).error).toBe('name is required (oracle_plugins lists them)');
  const required = await handlePluginSet({ name: 'search', enabled: false });
  expect(required.isError).toBe(true);
  expect(body(required).error).toBe('search is required and cannot be turned off');
  const bad = await handlePluginSet({ name: 'map3d', config: { spread: 'wide' } });
  expect(bad.isError).toBe(true);
  expect(body(await handlePlugins({ name: 'map3d' })).plugin.config.spread.value).toBe(8);
});

test('install and uninstall are listed too, map to their routes, and refuse what they must', async () => {
  const { handlePluginInstall, handlePluginUninstall } = await import('../../src/tools/plugins.ts');
  expect(mcpToolByName.get('oracle_plugin_install')?.readOnly).toBe(false);
  expect(mcpRestMapByName.get('oracle_plugin_install')).toMatchObject({ method: 'POST', path: '/api/plugins/install', body: 'args' });
  expect(mcpRestMapByName.get('oracle_plugin_uninstall')).toMatchObject({ method: 'POST', path: '/api/plugins/uninstall', body: 'args' });
  const notGithub = await handlePluginInstall({ source: 'https://evil.example/x/y' });
  expect(notGithub.isError).toBe(true);
  const builtin = await handlePluginUninstall({ name: 'planets' });
  expect(body(builtin).error).toContain('turn it off instead');
});
