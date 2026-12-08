// #3157: the plugin installer is refused on /mcp unless ARRA_MCP_ALLOW_PLUGIN_ADMIN=1; the read side and stdio are not touched.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { OracleMCPServer } from '@/mcp/server.ts';
import { mcpApp, openSession, listNames, callTool, proxyEnv, allGroups } from '@tests/mcp/support/mcp-http.ts';
import { pluginFixture } from '@tests/mcp/support/remote-plugins.ts';
import { callToolHandler, listToolsHandler } from '@tests/mcp/support/server.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => restore());

const REFUSED = 'is not served over remote MCP';
const ADMIN_CALLS: Array<[string, Record<string, unknown>]> = [
  ['oracle_plugin_install', { source: 'owner/repo' }],
  ['oracle_plugin_uninstall', { name: 'forum' }],
  ['oracle_plugin_set', { name: 'forum', enabled: false }],
  ['oracle_plugin_set', { name: 'forum', config: { limit: 3 } }],
  ['oracle_plugin_set', { name: 'forum', reset: true }],
];

async function appWithRuntime(env: Record<string, string> = {}) {
  const fixture = pluginFixture('zzremote', [{ name: 'zz_remote_hello' }]);
  return { fixture, app: mcpApp({ env, runtimeRef: createUnifiedRuntimeRef(await fixture.load()) }) };
}

test('by default /mcp hides install and uninstall and refuses every write with a clear error', async () => {
  const { fixture, app } = await appWithRuntime();
  try {
    const session = await openSession(app);
    const names = await listNames(app, session);
    expect(names).not.toContain('oracle_plugin_install');
    expect(names).not.toContain('oracle_plugin_uninstall');
    expect(names).toContain('oracle_plugins');
    for (const [name, args] of ADMIN_CALLS) {
      const called = await callTool(app, session, name, args);
      expect(called.isError).toBe(true);
      expect(called.text).toContain(`Tool "${name}" ${REFUSED}`);
      expect(called.text).toContain('ARRA_MCP_ALLOW_PLUGIN_ADMIN=1');
    }
  } finally {
    fixture.cleanup();
  }
});

test('with ARRA_MCP_ALLOW_PLUGIN_ADMIN=1 the admin tools are listed and not refused', async () => {
  const { fixture, app } = await appWithRuntime({ ARRA_MCP_ALLOW_PLUGIN_ADMIN: '1' });
  try {
    const session = await openSession(app);
    const names = await listNames(app, session);
    expect(names).toContain('oracle_plugin_install');
    expect(names).toContain('oracle_plugin_uninstall');
    for (const [name, args] of ADMIN_CALLS) expect((await callTool(app, session, name, args)).text).toContain('Cannot reach'); // past the gate, at the unreachable proxy target
  } finally {
    fixture.cleanup();
  }
});

test('plugin_set with nothing to write is not an admin call', async () => {
  const { fixture, app } = await appWithRuntime();
  try {
    expect((await callTool(app, await openSession(app), 'oracle_plugin_set', { name: 'forum' })).text).not.toContain(REFUSED);
  } finally {
    fixture.cleanup();
  }
});

test('stdio keeps install, uninstall and plugin_set writes', async () => {
  const fixture = pluginFixture('zzremote', []);
  const server = new OracleMCPServer({ toolGroups: allGroups, unifiedRuntime: await fixture.load(), watchPlugins: false, installSignalHandlers: false });
  try {
    const listed = (await listToolsHandler(server)()).tools.map((tool: { name: string }) => tool.name);
    expect(listed).toContain('oracle_plugin_install');
    expect(listed).toContain('oracle_plugin_uninstall');
    for (const [name, args] of ADMIN_CALLS) {
      const called = await callToolHandler(server)({ params: { name, arguments: args } });
      expect(called.content[0].text).toContain('Cannot reach'); // it got past the gate to the (unreachable) proxy target
    }
  } finally {
    await server.cleanup();
    fixture.cleanup();
  }
});
