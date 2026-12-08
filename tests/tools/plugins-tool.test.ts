/**
 * oracle_plugins / oracle_plugin_set (Nat 2026-12-07: "make we can config and list over mcp"): list the catalog, turn
 * a plugin on or off, change its settings, reset it. Embedded they call the same /api/plugins/catalog routes
 * in-process; in HTTP-proxy mode mcp-rest-map forwards them there.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '@/catalog/state.ts';
import { TOOL_GROUPS } from '@/config/tool-groups-core.ts';
import { setSetting } from '@/db/index.ts';
import { NAV_SETTING, readNav } from '@/menu/nav-store.ts';
import { mcpToolByName } from '@/tools/mcp-manifest.ts';
import { mcpRestMapByName } from '@/tools/mcp-rest-map.ts';
import { handlePluginSet, handlePlugins } from '@/tools/plugins.ts';
import type { ToolResponse } from '@/tools/types.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const body = (response: ToolResponse) => JSON.parse(response.content[0].text);
const reset = () => { setSetting(PLUGIN_STATE_SETTING, null); setSetting(NAV_SETTING, null); };
// An installed plugin with settings (no built-in has any since the map views became the plugin `views`).
const tmp = mkdtempSync(join(tmpdir(), 'arra-plugins-tool-'));
pluginDir(tmp, 'dial', {
  description: 'a plugin with settings', tier: 'extra',
  menu: [{ label: 'Dial', path: '/dial', section: 'workspace' }],
  configSchema: { type: 'object', properties: { spread: { type: 'number', default: 8, minimum: 1, maximum: 40, description: 'how far apart' } } },
});
beforeEach(() => { reset(); configureInstalledPlugins([tmp]); });
afterAll(() => { reset(); configureInstalledPlugins([]); rmSync(tmp, { recursive: true }); });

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
  // Features keep moving out of core (#3128), so no count is pinned: the fixture and a kernel built-in are both there.
  expect(all.plugins.map((p: { name: string }) => p.name)).toEqual(expect.arrayContaining(['dial', 'knowledge']));
  expect(all.outline).toContain('dial [extra] on: a plugin with settings');
  const core = body(await handlePlugins({ tier: 'core' }));
  expect(core.plugins.every((p: { tier: string }) => p.tier === 'core')).toBe(true);
  const one = body(await handlePlugins({ name: 'dial' }));
  expect(one.plugin.config.spread).toMatchObject({ type: 'number', value: 8, minimum: 1, maximum: 40 });
  const missing = await handlePlugins({ name: 'nope' });
  expect(missing.isError).toBe(true);
  expect(body(missing).names).toContain('memory-tiers');
});

test('oracle_plugin_set changes a setting that oracle_plugins then reads back', async () => {
  const set = await handlePluginSet({ name: 'dial', config: { spread: 12 } });
  expect(set.isError).toBeUndefined();
  expect(body(await handlePlugins({ name: 'dial' })).plugin.config.spread.value).toBe(12);
});

test('oracle_plugin_set turns a plugin off: its tab leaves the header; reset brings it back', async () => {
  const off = body(await handlePluginSet({ name: 'memory-tiers', enabled: false }));
  expect(off.plugin).toMatchObject({ name: 'memory-tiers', enabled: false });
  expect(readNav().sections.flatMap((s) => s.tabs.map((t) => t.path))).not.toContain('/memory');
  expect(body(await handlePluginSet({ name: 'memory-tiers', reset: true })).plugin.enabled).toBe(true);
  expect(readNav().sections.flatMap((s) => s.tabs.map((t) => t.path))).toContain('/memory');
});

test('mistakes come back as errors and change nothing', async () => {
  const noName = await handlePluginSet({ enabled: false });
  expect(noName.isError).toBe(true);
  expect(body(noName).error).toBe('name is required (oracle_plugins lists them)');
  const required = await handlePluginSet({ name: 'search', enabled: false });
  expect(required.isError).toBe(true);
  expect(body(required).error).toBe('search is required and cannot be turned off');
  const bad = await handlePluginSet({ name: 'dial', config: { spread: 'wide' } });
  expect(bad.isError).toBe(true);
  expect(body(await handlePlugins({ name: 'dial' })).plugin.config.spread.value).toBe(8);
});

test('install and uninstall are listed too, map to their routes, and refuse what they must', async () => {
  const { handlePluginInstall, handlePluginUninstall } = await import('@/tools/plugins.ts');
  expect(mcpToolByName.get('oracle_plugin_install')?.readOnly).toBe(false);
  expect(mcpRestMapByName.get('oracle_plugin_install')).toMatchObject({ method: 'POST', path: '/api/plugins/install', body: 'args' });
  expect(mcpRestMapByName.get('oracle_plugin_uninstall')).toMatchObject({ method: 'POST', path: '/api/plugins/uninstall', body: 'args' });
  const notGithub = await handlePluginInstall({ source: 'https://evil.example/x/y' });
  expect(notGithub.isError).toBe(true);
  const builtin = await handlePluginUninstall({ name: 'memory-tiers' });
  expect(body(builtin).error).toContain('turn it off instead');
});
