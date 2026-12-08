import { describe, expect, test } from 'bun:test';
import {
  filterMcpTools, groupLabel, mcpToolFiltersFromSearch, mcpToolSourceCounts, mcpToolSourceLabel,
  normalizeMcpTools, schemaText, toolDetailSource, toolMode, type McpTool,
} from '../toolView';

const pluginTool: McpTool = {
  name: 'echo.say', description: 'Echo a message', group: 'echo', source: 'plugin', plugin: 'echo',
  readOnly: true, inputSchema: { type: 'object' },
};
const coreTool: McpTool = { name: 'memory.write', description: 'Write memory', source: 'core', readOnly: false };

describe('tool labels', () => {
  test('group, mode and schema', () => {
    expect(groupLabel(pluginTool)).toBe('echo');
    expect(groupLabel({ name: 'x', description: '', plugin: 'p' })).toBe('plugin:p');
    expect(groupLabel({ name: 'x', description: '' })).toBe('mcp');
    expect(toolMode(pluginTool)).toBe('read-only');
    expect(toolMode(coreTool)).toBe('write');
    expect(toolMode({ name: 'x', description: '' })).toBe('unspecified');
    expect(schemaText(pluginTool)).toBe('{\n  "type": "object"\n}');
    expect(schemaText(coreTool)).toBe('{}');
  });

  test('normalizes plugin and core source labels', () => {
    expect(toolDetailSource(pluginTool)).toBe('plugin:echo');
    expect(toolDetailSource(coreTool)).toBe('core');
    expect(mcpToolSourceLabel({ name: 'x', description: '', source: 'plugin' })).toBe('plugin');
    expect(mcpToolSourceLabel(coreTool)).toBe('core');
  });
});

describe('filtering', () => {
  const tools = [pluginTool, coreTool];
  test('filters by source and free text', () => {
    expect(filterMcpTools(tools, '', 'all')).toHaveLength(2);
    expect(filterMcpTools(tools, '', 'plugin').map((t) => t.name)).toEqual(['echo.say']);
    expect(filterMcpTools(tools, '  WRITE ', 'all').map((t) => t.name)).toEqual(['memory.write']);
    expect(filterMcpTools(tools, 'plugin:echo', 'core')).toEqual([]);
    expect(mcpToolSourceCounts(tools)).toEqual({ plugin: 1, core: 1 });
  });

  test('reads filter defaults from the query string', () => {
    expect(mcpToolFiltersFromSearch('?q=echo&source=plugin')).toEqual({ query: 'echo', source: 'plugin' });
    expect(mcpToolFiltersFromSearch('query=x&source=bogus')).toEqual({ query: 'x', source: 'all' });
    expect(mcpToolFiltersFromSearch()).toEqual({ query: '', source: 'all' });
  });
});

describe('normalizeMcpTools', () => {
  test('unwraps the live {success,data} envelope and drops nameless rows', () => {
    const r = normalizeMcpTools({ success: true, data: { tools: [pluginTool, { description: 'no name' }, { name: 'n' }], total: 3 } });
    expect(r.tools.map((t) => t.name)).toEqual(['echo.say', 'n']);
    expect(r.tools[1].description).toBe('');
    expect(r.total).toBe(3);
  });
  test('accepts a bare payload and garbage', () => {
    expect(normalizeMcpTools({ tools: [coreTool] })).toEqual({ tools: [coreTool], total: 1 });
    expect(normalizeMcpTools(null)).toEqual({ tools: [], total: 0 });
  });
});
