// #3157: `remote: false` on a plugin tool keeps it off /mcp; stdio MCP (no remote policy) still lists and runs it.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { OracleMCPServer } from '@/mcp/server.ts';
import { mcpApp, openSession, listNames, callTool, proxyEnv, allGroups } from '@tests/mcp/support/mcp-http.ts';
import { pluginFixture } from '@tests/mcp/support/remote-plugins.ts';
import { callToolHandler, listToolsHandler } from '@tests/mcp/support/server.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => restore());

const TOOLS = [{ name: 'zz_remote_open' }, { name: 'zz_local_only', remote: false }];

test('a remote:false tool is absent from /mcp and a call to it is an unknown tool', async () => {
  const fixture = pluginFixture('zzremote', TOOLS);
  try {
    const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
    const session = await openSession(app);
    const names = await listNames(app, session);
    expect(names).toContain('zz_remote_open');
    expect(names).not.toContain('zz_local_only');
    const called = await callTool(app, session, 'zz_local_only');
    expect(called.isError).toBe(true);
    expect(called.text).toBe('Error: Unknown tool: zz_local_only');
  } finally {
    fixture.cleanup();
  }
});

test('the same tool is listed and callable on stdio (no remote policy)', async () => {
  const fixture = pluginFixture('zzremote', TOOLS);
  const server = new OracleMCPServer({ toolGroups: allGroups, unifiedRuntime: await fixture.load(), watchPlugins: false, installSignalHandlers: false });
  try {
    const listed = (await listToolsHandler(server)()).tools.map((tool: { name: string }) => tool.name);
    expect(listed).toContain('zz_local_only');
    const called = await callToolHandler(server)({ params: { name: 'zz_local_only', arguments: { who: 'stdio' } } });
    expect(JSON.parse(called.content[0].text)).toEqual({ hello: 'stdio' });
  } finally {
    await server.cleanup();
    fixture.cleanup();
  }
});
