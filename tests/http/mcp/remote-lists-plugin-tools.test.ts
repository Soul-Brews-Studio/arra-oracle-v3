// #3157: /mcp serves the tools of the plugins the server has loaded, next to the remoteable core tools, and follows a plugin going away.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { mcpApp, openSession, listNames, callTool, proxyEnv } from '@tests/mcp/support/mcp-http.ts';
import { pluginFixture } from '@tests/mcp/support/remote-plugins.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => restore());

test('/mcp lists the loaded plugin tools next to the core tools, and a call runs the plugin handler', async () => {
  const fixture = pluginFixture('zzremote', [{ name: 'zz_remote_hello', readOnly: true }]);
  try {
    const app = mcpApp({ runtimeRef: createUnifiedRuntimeRef(await fixture.load()) });
    const session = await openSession(app);
    const names = await listNames(app, session);
    expect(names).toContain('zz_remote_hello');
    expect(names).toContain('oracle_search');
    expect(names).not.toContain('oracle_mcp_call'); // the core allowlist still holds
    const called = await callTool(app, session, 'zz_remote_hello', { who: 'remote' });
    expect(called.isError).toBeUndefined();
    expect(JSON.parse(called.text)).toEqual({ hello: 'remote' });
  } finally {
    fixture.cleanup();
  }
});

test('a plugin switched off disappears from /mcp on the next request, no restart', async () => {
  const fixture = pluginFixture('zzremote', [{ name: 'zz_remote_hello' }]);
  try {
    const ref = createUnifiedRuntimeRef(await fixture.load());
    const app = mcpApp({ runtimeRef: ref });
    const session = await openSession(app);
    expect(await listNames(app, session)).toContain('zz_remote_hello');
    ref.current = await pluginFixture('zzempty', []).load(); // what the watcher does when the plugin goes
    expect(await listNames(app, session)).not.toContain('zz_remote_hello');
    expect((await callTool(app, session, 'zz_remote_hello')).text).toContain('Unknown tool: zz_remote_hello');
  } finally {
    fixture.cleanup();
  }
});

test('a whitelisted plugin tool (enabled_tools) is not stripped by the remote core allowlist', async () => {
  const fixture = pluginFixture('zzremote', [{ name: 'zz_remote_quiet', enabledByDefault: false }]);
  try {
    const ref = createUnifiedRuntimeRef(await fixture.load());
    const quiet = mcpApp({ runtimeRef: ref });
    expect(await listNames(quiet, await openSession(quiet))).not.toContain('zz_remote_quiet'); // off by default: not offered
    const app = mcpApp({ runtimeRef: ref, toolGroups: { search: true, knowledge: true, session: true, oracle: true, trace: true, standalone: true, enabled_tools: ['zz_remote_quiet'] } });
    expect(await listNames(app, await openSession(app))).toContain('zz_remote_quiet');
  } finally {
    fixture.cleanup();
  }
});
