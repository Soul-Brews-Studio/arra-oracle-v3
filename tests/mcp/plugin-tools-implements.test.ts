// A plugin's federation tool keeps its `implements` on the way into the MCP server (#3168). It was dropped, so a
// paired oracle never saw arra-signal's oracle_chat_receive (arra.chat/1): "m5 does not take chat".
import { expect, test } from 'bun:test';
import { pluginMcpToolsFrom } from '@/mcp/plugin-tools.ts';
import { peerSees } from '@/mcp/peer-policy.ts';
import { toMcpToolDefinition } from '@/tools/mcp-manifest.ts';
import { runtimeReturning } from './support/plugin-runtime.ts';

const peer = { authInfo: { clientId: 'peer:white' } };

test('implements survives, peers see the tool, and tools/list carries it in _meta', () => {
  const [tool] = pluginMcpToolsFrom(runtimeReturning({}, { name: 'oracle_chat_receive', implements: ['arra.chat/1'] }));
  expect(tool.implements).toEqual(['arra.chat/1']);
  expect(peerSees(peer, tool)).toBe(true);
  expect((toMcpToolDefinition(tool) as { _meta?: Record<string, unknown> })._meta).toEqual({ 'arra/implements': ['arra.chat/1'] });
});

test('a plugin tool without an interface stays hidden from peers', () => {
  const [tool] = pluginMcpToolsFrom(runtimeReturning({}));
  expect(tool.implements).toBeUndefined();
  expect(peerSees(peer, tool)).toBe(false);
});
