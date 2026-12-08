import { expect, test } from 'bun:test';
import { defaultMcpToolOrder } from '@/tools/mcp-manifest.ts';

test('MCP manifest default order appends enabled MCP-IN bridge tools', () => {
  const order = defaultMcpToolOrder(['____IMPORTANT']);
  expect(order.slice(-3)).toEqual(['oracle_mcp_list_tools', 'oracle_mcp_call', 'oracle_tools']);
});
