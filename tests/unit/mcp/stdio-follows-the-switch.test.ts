// The stdio MCP process has a plugin runtime of its own: it follows the switch saved in its database, or in proxy mode the one of the server it talks to.
import { afterEach, expect, test } from 'bun:test';
import { savePluginChoice, PLUGIN_STATE_SETTING } from '@/catalog/state.ts';
import { setSetting } from '@/db/index.ts';
import { defaultTenantRefusal } from '@/middleware/default-tenant.ts';
import { validateTenantToken } from '@/middleware/tenant.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { createMcpPluginRuntime } from '@/mcp/plugin-runtime.ts';
import { setUnifiedPluginSwitch } from '@/plugins/unified-loader.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

let server: ReturnType<typeof Bun.serve> | undefined;
afterEach(() => { setSetting(PLUGIN_STATE_SETTING, null); setUnifiedPluginSwitch(null); server?.stop(true); server = undefined; });

function plugins() {
  const root = tempDir('zz-stdio-');
  for (const name of ['zz-one', 'zz-two']) pluginDir(root, name, { mcpTools: [{ name: `${name.replace('-', '_')}_tool`, description: 'made up', inputSchema: { type: 'object' }, handler: 'default' }] }, 'export default () => ({ ok: true, body: 1 });\n');
  return root;
}
const names = async (runtime: ReturnType<typeof createMcpPluginRuntime>) => (await runtime.current()).mcpTools.map((tool) => tool.name).sort();

test('its own database: off before the start and off while it runs', async () => {
  savePluginChoice('zz-one', { enabled: false });
  const runtime = createMcpPluginRuntime({ dirs: [plugins()], watch: false });
  expect(await names(runtime)).toEqual(['zz_two_tool']);
  savePluginChoice('zz-two', { enabled: false });
  expect(await names(runtime)).toEqual([]);
  expect(await (await runtime.current()).callMcpTool('zz_two_tool', {})).toMatchObject({ ok: false });
});

test('proxy mode: the server decides, and its last word stands while it is silent', async () => {
  let off = ['zz-one'];
  let status = 200;
  server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => Response.json({ plugins: ['zz-one', 'zz-two'].map((name) => ({ name, enabled: !off.includes(name) })) }, { status }) });
  savePluginChoice('zz-two', { enabled: false }); // a row in a local database is not asked
  const said: string[] = [];
  const runtime = createMcpPluginRuntime({ dirs: [plugins()], watch: false, proxyMode: true, serverUrl: `http://127.0.0.1:${server.port}`, warn: (line) => said.push(line) });
  expect(await names(runtime)).toEqual(['zz_two_tool']);
  off = [];
  expect(await names(runtime)).toEqual(['zz_one_tool', 'zz_two_tool']);
  off = ['zz-two'];
  expect(await names(runtime)).toEqual(['zz_one_tool']);
  status = 500;
  for (let i = 0; i < 2; i += 1) expect(await names(runtime)).toEqual(['zz_one_tool']);
  expect(said.filter((line) => line.includes('did not say'))).toHaveLength(1);
});

test('proxy mode: a plugin that is off while the folders are still being read appears when it is switched on', async () => {
  let on = false;
  server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => Response.json({ plugins: [{ name: 'zz-one', enabled: on }, { name: 'zz-two', enabled: true }] }) });
  const root = plugins();
  for (let i = 0; i < 400; i += 1) pluginDir(root, `aa-${i}`, {}); // read before the two: the server's answer is here first
  const runtime = createMcpPluginRuntime({ dirs: [root], watch: false, proxyMode: true, serverUrl: `http://127.0.0.1:${server.port}`, warn: () => {} });
  expect(await names(runtime)).toEqual(['zz_two_tool']);
  on = true;
  expect(await names(runtime)).toEqual(['zz_one_tool', 'zz_two_tool']);
});

test('proxy mode, pinned to a space of a server whose default space has a token too: it asks as that space', async () => {
  const tokens = 'default=made-up-default,relic=made-up-relic';
  server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (request) => {
    process.env.ORACLE_TENANT_TOKENS = tokens; // what the server checks, not this process
    try {
      const refused = defaultTenantRefusal(request);
      if (refused) return refused;
      validateTenantToken(request.headers, request.headers.get('x-oracle-tenant') ?? 'default');
    } finally { delete process.env.ORACLE_TENANT_TOKENS; }
    return Response.json({ plugins: ['zz-one', 'zz-two'].map((name) => ({ name, enabled: name === 'zz-two' })) });
  } });
  const undo = setEnv({ ORACLE_TENANT_TOKENS: undefined, ORACLE_TENANT_ID: 'relic', ORACLE_TENANT_TOKEN: 'made-up-relic' });
  try {
    const said: string[] = [];
    const runtime = createMcpPluginRuntime({ dirs: [plugins()], watch: false, proxyMode: true, serverUrl: `http://127.0.0.1:${server.port}`, warn: (line) => said.push(line) });
    expect(await names(runtime)).toEqual(['zz_two_tool']);
    expect(said.filter((line) => line.includes('did not say'))).toEqual([]);
  } finally { undo(); }
});

test('an answer without a plugin list changes nothing, and the line says what the server answered', async () => {
  let answer = () => Response.json({ plugins: [{ name: 'zz-one', enabled: false }, { name: 'zz-two', enabled: true }] });
  server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => answer() });
  const said: string[] = [];
  const runtime = createMcpPluginRuntime({ dirs: [plugins()], watch: false, proxyMode: true, serverUrl: `http://127.0.0.1:${server.port}`, warn: (line) => said.push(line) });
  expect(await names(runtime)).toEqual(['zz_two_tool']);
  for (const plugins of [[], [{ enabled: true }]]) { answer = () => Response.json({ plugins }); expect(await names(runtime)).toEqual(['zz_two_tool']); }
  answer = () => Response.json({ error: 'no' }, { status: 401 });
  expect(await names(runtime)).toEqual(['zz_two_tool']);
  expect(said.filter((line) => line.includes('did not say')).map((line) => /\((.*?)[:)]/.exec(line)?.[1])).toEqual(['its answer holds no plugin list', 'HTTP 401']);
});
