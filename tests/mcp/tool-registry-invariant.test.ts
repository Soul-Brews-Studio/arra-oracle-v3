import { describe, expect, test } from 'bun:test';
import {
  ALL_TOOL_NAMES,
  ALWAYS_ON_TOOLS,
  getDisabledTools,
  type ToolGroupConfig,
} from '@/config/tool-groups.ts';
import { mcpTools } from '@/tools/mcp-manifest.ts';
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { allToolGroups, callToolHandler, withProxyServer } from './support/server.ts';

const ALL_GROUPS_ON: ToolGroupConfig = {
  search: true, knowledge: true, session: true,
  oracle: true, trace: true, standalone: true,
};

/**
 * A built-in tool the config system does not know about cannot be turned off.
 * src/mcp/server.ts re-appends every registry tool with `enabledByDefault !== false`
 * that the whitelist did not name, so anything outside ALL_TOOL_NAMES is exposed
 * unconditionally — which is exactly how oracle_ask, oracle_recap and the two
 * bridge tools drifted out of reach in #2822.
 *
 * If you add a tool to `mcpTools`, give it a TOOL_GROUPS home (or add it to
 * ALWAYS_ON_TOOLS with a stated reason). These tests are the guard.
 */
describe('MCP tool registry ↔ tool-group config invariant', () => {
  test('every built-in MCP tool is governed by the config vocabulary', () => {
    const orphans = mcpTools.map((tool) => tool.name).filter((name) => !ALL_TOOL_NAMES.has(name));
    expect(orphans).toEqual([]);
  });

  test('every built-in MCP tool can actually be disabled by config', () => {
    const unreachable = mcpTools
      .map((tool) => tool.name)
      .filter((name) => !getDisabledTools({ ...ALL_GROUPS_ON, disabled_tools: [name] }).has(name));
    expect(unreachable).toEqual([]);
  });

  test('always-on tools are declared, not accidental', () => {
    for (const name of ALWAYS_ON_TOOLS) {
      expect(ALL_TOOL_NAMES.has(name)).toBe(true);
      expect(mcpTools.some((tool) => tool.name === name)).toBe(true);
    }
  });

  /**
   * A tool that moved to a plugin (the forum's four, #3148) is no longer a built-in, so the config vocabulary above does not
   * hold it: its manifest `group` is not a key of the tool-group config, and a group switch cannot reach it. What reaches it
   * is its NAME in `disabled_tools` (`explicitDisabledTools` in src/mcp/server.ts). This test says so on purpose, so the day
   * a plugin tool gets a group switch it fails and the line above is rewritten, not forgotten.
   */
  test('a plugin-provided tool is disabled by name, and its group is not a config key', async () => {
    const fixtures = join(import.meta.dir, '..', 'plugins', 'sdk', 'fixtures');
    const runtime = await loadUnifiedPlugins({ dirs: [fixtures], warn: () => {} });
    const tool = runtime.mcpTools.find((t: { name: string }) => t.name === 'host_probe_tenant')!;
    expect(ALL_TOOL_NAMES.has(tool.name)).toBe(false);
    expect(getDisabledTools({ ...ALL_GROUPS_ON, disabled_tools: [tool.name] }).has(tool.name)).toBe(false); // the group config does not know it
    const call = async (config: ToolGroupConfig) => {
      const server = withProxyServer({ toolGroups: config, unifiedRuntime: runtime });
      try { return (await callToolHandler(server)({ params: { name: tool.name, arguments: {} } })).content[0].text as string; } finally { await server.cleanup(); }
    };
    expect(await call(allToolGroups)).toContain('"id"');
    expect(await call({ ...allToolGroups, disabled_tools: [tool.name] })).toContain('is disabled by tool group config');
  });
});
