import { describe, expect, test } from 'bun:test';
import { mcpToolPath, mcpToolsPath, routeToolName, toolBrowserReturnPath } from '../toolView';

describe('MCP route paths', () => {
  test('encodes tool names in the detail route', () => {
    expect(mcpToolPath('plugin:echo')).toBe('/mcp/tools/plugin%3Aecho');
    expect(routeToolName('plugin%3Aecho')).toBe('plugin:echo');
    expect(routeToolName('%E0%A4%A')).toBe('%E0%A4%A');
    expect(routeToolName(undefined)).toBe('');
  });

  test('builds shareable MCP tool filter URLs', () => {
    expect(mcpToolsPath()).toBe('/mcp');
    expect(mcpToolsPath({ q: ' echo ', source: 'plugin' })).toBe('/mcp?q=echo&source=plugin');
    expect(mcpToolsPath({ q: '   ', source: 'all' })).toBe('/mcp');
  });

  test('returns to a browser view scoped to the tool', () => {
    expect(toolBrowserReturnPath(null)).toBe('/mcp');
    expect(toolBrowserReturnPath({ name: 'echo.say', description: '', source: 'plugin', plugin: 'echo' }))
      .toBe('/mcp?q=echo&source=plugin');
    expect(toolBrowserReturnPath({ name: 'memory.write', description: '', source: 'core' }))
      .toBe('/mcp?q=memory.write&source=core');
  });
});
