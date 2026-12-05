import { describe, expect, test } from 'bun:test';
import { groupState, parseToolConfig, servedSummary, toggleGroup, toggleTool } from '../toolsConfigModel';

const raw = {
  groups: [
    { group: 'search', tools: [{ name: 'oracle_search', enabled: true }, { name: 'oracle_read', enabled: false }] },
    { group: 'forum', tools: [{ name: 'oracle_thread', enabled: false }] },
    { group: 7, tools: [] },
    { group: 'bad-tools', tools: [{ nope: 1 }, { name: 'x', enabled: 'yes' }] },
  ],
  enabled_tools: ['oracle_search', 'oracle_mcp_call', 3],
  disabled_tools: ['oracle_read', 'oracle_thread'],
  always_on_tools: ['oracle_mcp_call'],
  config_path: '/tmp/arra.config.json',
  config_exists: false,
  env_override: true,
};

describe('tools config model', () => {
  test('parses defensively: bad groups and non-string tools are dropped', () => {
    const c = parseToolConfig(raw);
    expect(c.groups.map((g) => g.group)).toEqual(['search', 'forum', 'bad-tools']);
    expect(c.groups[2].tools).toEqual([{ name: 'x', enabled: false }]);
    expect(c.enabled_tools).toEqual(['oracle_search', 'oracle_mcp_call']);
    expect(c.env_override).toBe(true);
    expect(servedSummary(c)).toBe('2 of 4 tools served');
  });

  test('a payload with no groups is an error, not an empty page', () => {
    expect(() => parseToolConfig({ groups: [] })).toThrow('returned no tool groups');
    expect(() => parseToolConfig('nope')).toThrow('non-object payload');
  });

  test('toggleTool flips one name in the allow-list', () => {
    const c = parseToolConfig(raw);
    expect(toggleTool(c, 'oracle_read')).toContain('oracle_read');
    expect(toggleTool(c, 'oracle_search')).not.toContain('oracle_search');
  });

  test('toggleGroup turns a partial group off, an off group on', () => {
    const c = parseToolConfig(raw);
    expect(groupState(c, 'search')).toBe('some');
    expect(toggleGroup(c, 'search')).toEqual(['oracle_mcp_call']);
    expect(groupState(c, 'forum')).toBe('none');
    expect(toggleGroup(c, 'forum')).toContain('oracle_thread');
    expect(toggleGroup(c, 'missing')).toEqual(c.enabled_tools);
  });

  test('groupState all / none for empty or unknown groups', () => {
    const c = parseToolConfig({ ...raw, enabled_tools: ['oracle_search', 'oracle_read'] });
    expect(groupState(c, 'search')).toBe('all');
    expect(groupState(c, 'nope')).toBe('none');
  });
});
