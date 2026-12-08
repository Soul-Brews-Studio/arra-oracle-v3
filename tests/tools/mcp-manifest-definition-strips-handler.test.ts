import { expect, test } from 'bun:test';
import { mcpToolByName, toMcpToolDefinition } from '@/tools/mcp-manifest.ts';

test('MCP manifest definitions omit runtime handlers', () => {
  const tool = mcpToolByName.get('oracle_search')!;
  // no handler, handlerId or group; `_meta` carries the federation interfaces (src/federation/)
  expect(toMcpToolDefinition(tool)).toEqual({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema, _meta: { 'arra/implements': ['arra.search/1'] } });
});
