// #3157: a plugin tool call over /mcp is capped at 120 s whatever its own timeoutMs; stdio passes no cap.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { OracleMCPServer } from '@/mcp/server.ts';
import { mcpApp, openSession, callTool, proxyEnv, allGroups } from '@tests/mcp/support/mcp-http.ts';
import { callToolHandler } from '@tests/mcp/support/server.ts';
import { runtimeReturning } from '@tests/mcp/support/plugin-runtime.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => restore());

function spyRuntime() {
  const limits: unknown[] = [];
  const runtime = runtimeReturning({ body: { ok: true } }, { name: 'zz_long', timeoutMs: 200_000 });
  runtime.callMcpTool = async (_name, _args, given) => { limits.push(given); return { body: { ok: true } }; };
  return { runtime, limits };
}

test('/mcp hands the runtime a 120 s cap for a tool that asks for 200 s', async () => {
  const { runtime, limits } = spyRuntime();
  const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(runtime) });
  expect((await callTool(app, await openSession(app), 'zz_long')).isError).toBeUndefined();
  expect(limits).toEqual([{ maxTimeoutMs: 120_000 }]);
});

test('stdio hands the runtime no cap', async () => {
  const { runtime, limits } = spyRuntime();
  const server = new OracleMCPServer({ toolGroups: allGroups, unifiedRuntime: runtime, watchPlugins: false, installSignalHandlers: false });
  try {
    await callToolHandler(server)({ params: { name: 'zz_long', arguments: {} } });
    expect(limits).toEqual([{ maxTimeoutMs: undefined }]);
  } finally {
    await server.cleanup();
  }
});
