import { describe, expect, it } from 'bun:test';
import { writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { callExternalMcpTool, listExternalMcpTools } from '@/mcp/client.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { sdk } from '@tests/mcp/support/external-server.ts';

const repoRoot = resolve(`${import.meta.dir}/../../../src/mcp/__tests__`, '../../..');

function writeFixtureServer(): string {
  const script = join(tempDir('mcp-fixture-'), 'server.mjs');
  writeFileSync(script, `
import { Server } from ${sdk('server/index.js')};
import { StdioServerTransport } from ${sdk('server/stdio.js')};
import { CallToolRequestSchema, ListToolsRequestSchema } from ${sdk('types.js')};
const server = new Server({ name: 'fixture', version: '0.0.0' }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [{ name: 'echo', description: 'Echo input', inputSchema: { type: 'object', properties: { message: { type: 'string' } } } }] }));
server.setRequestHandler(CallToolRequestSchema, async (request) => ({ content: [{ type: 'text', text: JSON.stringify({ echo: request.params.arguments?.message ?? null }) }] }));
await server.connect(new StdioServerTransport());
`);
  return script;
}

describe('MCP-IN stdio client', () => {
  it('lists tools from an external MCP server', async () => {
    const script = writeFixtureServer();
    const tools = await listExternalMcpTools({ command: 'bun', args: [script], cwd: repoRoot });
    expect(tools).toEqual([{ name: 'echo', description: 'Echo input', inputSchema: { type: 'object', properties: { message: { type: 'string' } } } }]);
  }, 10_000);

  it('calls one external MCP tool as input', async () => {
    const script = writeFixtureServer();
    const result = await callExternalMcpTool({ command: 'bun', args: [script], cwd: repoRoot, toolName: 'echo', toolArgs: { message: 'hello' } });
    expect(result.content?.[0]?.type).toBe('text');
    expect(result.content?.[0]?.text).toBe('{"echo":"hello"}');
  }, 10_000);
});
