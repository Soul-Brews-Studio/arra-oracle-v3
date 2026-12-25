import { describe, it, expect } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  ALL_TOOL_NAMES,
  ALWAYS_ON_TOOLS,
  TOOL_GROUPS,
  TOOL_PLUGINS,
  getDisabledTools,
  getEnabledToolNames,
  loadToolGroupConfig,
  type ToolGroupConfig,
} from '@/config/tool-groups.ts';

describe('tool-groups', () => {
  it('defines groups with correct tool counts', () => {
    expect(Object.keys(TOOL_GROUPS)).toHaveLength(6); // the forum group left with the arra-forum plugin (#3148)
    // oracle_ask left core for the arra-ask plugin (#3136): a plugin tool names its own group (`search` in its plugin.json).
    expect(TOOL_GROUPS.search).toHaveLength(5);
    expect(TOOL_GROUPS.search).not.toContain('oracle_ask');
    // 18: oracle_tools (the tool switch) joined the knowledge group beside oracle_plugin_set.
    // 23: the five memory-tier tools (oracle_tiers, _tier_docs, _tier_set, _tier_move, _tier_resolve).
    // 24: oracle_tier_usage (this line still said 23 after it landed). 25: oracle_plugin_switch, many plugins in one call.
    expect(TOOL_GROUPS.knowledge).toHaveLength(28); // 27: oracle_type_list, oracle_type_get (content types); 28: oracle_type_set (the on/off switch)
    expect(TOOL_GROUPS.knowledge).toContain('oracle_tier_set');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_tools');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_vector_set');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_status');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_vault');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_hub');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_menu');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_menu_set');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_plugins');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_plugin_set');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_plugin_install');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_plugin_index');
    expect(TOOL_GROUPS.knowledge).toContain('oracle_plugin_uninstall');
    expect(TOOL_GROUPS.oracle).toEqual(['oracle_profile', 'oracle_recap']);
    expect(TOOL_GROUPS.trace).toHaveLength(7);
    expect(TOOL_GROUPS.standalone).toHaveLength(2);
  });

  it('defines trace and dig as separate manifest plugins', () => {
    expect(TOOL_PLUGINS.trace.tools).toEqual(['oracle_trace', 'oracle_trace_distill']);
    expect(TOOL_PLUGINS.dig.tools).toContain('oracle_trace_get');
    expect(TOOL_PLUGINS.dig.tools).not.toContain('oracle_trace');
    expect(TOOL_PLUGINS.oracle.tools).toEqual(['oracle_profile', 'oracle_recap']);
  });

  it('keeps always-on bridge tools enabled by default but still disableable', () => {
    const config: ToolGroupConfig = {
      search: false, knowledge: false, session: false,
      oracle: false, trace: false, standalone: false,
    };
    for (const tool of ALWAYS_ON_TOOLS) {
      expect(ALL_TOOL_NAMES.has(tool)).toBe(true);
      expect(getEnabledToolNames(config)).toContain(tool);
      expect(getDisabledTools(config).has(tool)).toBe(false);
    }
    const blocked = { ...config, disabled_tools: [...ALWAYS_ON_TOOLS] };
    for (const tool of ALWAYS_ON_TOOLS) {
      expect(getEnabledToolNames(blocked)).not.toContain(tool);
      expect(getDisabledTools(blocked).has(tool)).toBe(true);
    }
  });

  it('returns empty set when all groups enabled', () => {
    const config: ToolGroupConfig = {
      search: true, knowledge: true, session: true,
      oracle: true, trace: true, standalone: true,
    };
    expect(getDisabledTools(config).size).toBe(0);
  });

  it('disables correct tools when groups are off', () => {
    const config: ToolGroupConfig = {
      search: true, knowledge: true, session: true,
      oracle: true, trace: false, standalone: true,
    };
    const disabled = getDisabledTools(config);
    expect(disabled.has('oracle_trace')).toBe(true);
    expect(disabled.has('oracle_trace_list')).toBe(true);
    expect(disabled.has('oracle_trace_distill')).toBe(true);
    expect(disabled.has('oracle_search')).toBe(false);
    expect(disabled.has('oracle_search_chain')).toBe(false);
    expect(disabled.has('oracle_learn')).toBe(false);
    expect(disabled.has('oracle_profile')).toBe(false);
    const oracleDisabled = getDisabledTools({ ...config, oracle: false, trace: true });
    expect(oracleDisabled.has('oracle_profile')).toBe(true);
    expect(oracleDisabled.has('oracle_trace_distill')).toBe(false);
  });

  it('disabled_tools adds per-tool blocks on top of group config', () => {
    const config: ToolGroupConfig = {
      search: true, knowledge: true, session: true,
      oracle: true, trace: true, standalone: true,
      disabled_tools: ['oracle_supersede', 'oracle_verify'],
    };
    const disabled = getDisabledTools(config);
    expect(disabled.has('oracle_supersede')).toBe(true);
    expect(disabled.has('oracle_verify')).toBe(true);
    expect(disabled.has('oracle_learn')).toBe(false);
    expect(disabled.has('oracle_profile')).toBe(false);
    expect(disabled.has('oracle_reflect')).toBe(false);
  });

  it('enabled_tools whitelist overrides group-disabled', () => {
    const config: ToolGroupConfig = {
      search: true, knowledge: true, session: true,
      oracle: true, trace: true, standalone: false,
      enabled_tools: ['oracle_verify'],
    };
    const disabled = getDisabledTools(config);
    expect(disabled.has('oracle_reflect')).toBe(true);
    expect(disabled.has('oracle_verify')).toBe(false);
  });

  it('enabled_tools whitelist overrides a per-tool block (whitelist wins last)', () => {
    const config: ToolGroupConfig = {
      search: true, knowledge: true, session: true,
      oracle: true, trace: true, standalone: true,
      disabled_tools: ['oracle_supersede'],
      enabled_tools: ['oracle_supersede'],
    };
    expect(getDisabledTools(config).has('oracle_supersede')).toBe(false);
  });

  it('ignores unknown tool names in disabled_tools and enabled_tools', () => {
    const config: ToolGroupConfig = {
      search: true, knowledge: true, session: true,
      oracle: true, trace: true, standalone: true,
      disabled_tools: ['typo_search', 'oracle_search'],
      enabled_tools: ['also_typo'],
    };
    const disabled = getDisabledTools(config);
    expect(disabled.has('oracle_search')).toBe(true);
    expect(disabled.has('oracle_search_chain')).toBe(false);
    expect(disabled.has('typo_search')).toBe(false);
    expect(disabled.has('also_typo')).toBe(false);
  });

  it('all tool names follow oracle_ prefix convention', () => {
    for (const tools of Object.values(TOOL_GROUPS)) {
      for (const tool of tools) {
        expect(tool).toMatch(/^oracle_/);
      }
    }
  });

  it('defaults to manifest order when no plugin manifest is present', () => {
    const config: ToolGroupConfig = {
      search: true, knowledge: true, session: true,
      oracle: true, trace: true, standalone: true,
    };
    const names = getEnabledToolNames(config);

    expect(names[0]).toBe('____IMPORTANT');
    expect(names.indexOf('oracle_search')).toBeLessThan(names.indexOf('oracle_learn'));
    expect(names.indexOf('oracle_trace')).toBeLessThan(names.indexOf('oracle_trace_get'));
  });

  it('plugin manifest controls enablement and weight order', () => {
    const config: ToolGroupConfig = {
      search: true, knowledge: true, session: true,
      oracle: true, trace: true, standalone: true,
      plugins: [
        { name: 'dig', enabled: true, tier: 'standard', weight: 10 },
        { name: 'trace', enabled: false, tier: 'standard', weight: 1 },
        { name: 'search', enabled: true, tier: 'core', weight: 20 },
      ],
    };
    const names = getEnabledToolNames(config);

    expect(names[0]).toBe('oracle_trace_list');
    expect(names).toContain('oracle_trace_get');
    expect(names).not.toContain('oracle_trace');
    expect(names.indexOf('oracle_trace_get')).toBeLessThan(names.indexOf('oracle_search'));
  });

  it('legacy flat disabled/enabled tools override manifest and normalize aliases', () => {
    const config: ToolGroupConfig = {
      search: true, knowledge: true, session: true,
      oracle: true, trace: true, standalone: true,
      plugins: [{ name: 'search', enabled: true }],
      disabled_tools: ['oracle_search'],
      enabled_tools: ['arra_trace_get'],
    };
    const names = getEnabledToolNames(config);
    const disabled = getDisabledTools(config);

    expect(names).not.toContain('oracle_search');
    expect(names).toContain('oracle_trace_get');
    expect(disabled.has('oracle_search')).toBe(true);
    expect(disabled.has('oracle_trace_get')).toBe(false);
  });

  it('loads repo-local plugins.json manifest', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-plugin-manifest-'));
    try {
      fs.writeFileSync(
        path.join(dir, 'plugins.json'),
        JSON.stringify({ plugins: [{ name: 'dig', enabled: true, weight: 1 }] }),
      );
      const config = loadToolGroupConfig(dir);
      expect(config.plugins?.[0]?.name).toBe('dig');
      expect(getEnabledToolNames(config)).toContain('oracle_trace_chain');
      expect(getEnabledToolNames(config)).not.toContain('oracle_search');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ignores malformed tool toggles and plugin manifest entries', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-plugin-manifest-'));
    try {
      fs.writeFileSync(
        path.join(dir, 'arra.config.json'),
        JSON.stringify({
          tools: { search: false, knowledge: 'false', typo: false },
          plugins: [
            { name: ' dig ', enabled: true, weight: 1 },
            { name: '', enabled: true },
            { name: 'search', enabled: 'false', tier: 'unknown', weight: Number.POSITIVE_INFINITY },
          ],
        }),
      );
      const config = loadToolGroupConfig(dir);
      expect(config.search).toBe(false);
      expect(config.knowledge).toBe(true);
      expect(config.plugins).toEqual([{ name: 'dig', enabled: true, weight: 1 }, { name: 'search' }]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads mcp surface toggle from config file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-plugin-manifest-'));
    try {
      fs.writeFileSync(path.join(dir, 'arra.config.json'), JSON.stringify({ mcp: false }));
      const config = loadToolGroupConfig(dir);
      expect(config.mcp).toBe(false);
      expect(config.search).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
