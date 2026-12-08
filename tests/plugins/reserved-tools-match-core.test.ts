// #3157: the loader's list of core tool names (src/plugins/reserved-tools.ts) is core's own manifest, not a copy that can drift.
import { expect, test } from 'bun:test';
import { reservedMcpToolNames } from '@/plugins/reserved-tools.ts';
import { mcpToolByName } from '@/tools/mcp-manifest.ts';

test('every core MCP tool name is reserved, and nothing else is', () => {
  expect([...reservedMcpToolNames()].sort()).toEqual([...mcpToolByName.keys()].sort());
  expect(reservedMcpToolNames().size).toBeGreaterThan(30);
});
