// One plugin runtime, both MCP transports (#3157): the stdio server and Streamable HTTP /mcp are asked for the same moved tool.
import { OracleMCPServer } from '@/mcp/server.ts';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import type { UnifiedRuntime } from '@/plugins/unified-loader.ts';
import { allGroups, callTool, mcpApp, openSession } from './mcp-http.ts';
import { callToolHandler } from './server.ts';

export const TOOL = 'zz_moved_tool';
/** The table entry the tests inject with `withMoved`: the tool left core for the plugin `zzmoved`. */
export const MOVED = { zzmoved: { repo: 'Soul-Brews-Studio/arra-zzmoved', paths: ['/api/zz-moved'], tools: [TOOL] } };
export const HEAD = `Error: Tool "${TOOL}" moved to plugin "zzmoved" (Soul-Brews-Studio/arra-zzmoved)`;

export type Answer = { isError?: boolean; text: string };

export async function askStdio(runtime: UnifiedRuntime, tool = TOOL): Promise<Answer> {
  const server = new OracleMCPServer({ toolGroups: allGroups, unifiedRuntime: runtime, watchPlugins: false, installSignalHandlers: false });
  try {
    const response = await callToolHandler(server)({ params: { name: tool, arguments: {} } });
    return { isError: response.isError, text: response.content[0].text };
  } finally {
    await server.cleanup();
  }
}

export async function askRemote(runtime: UnifiedRuntime, tool = TOOL): Promise<Answer> {
  const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(runtime) });
  return callTool(app, await openSession(app), tool);
}
