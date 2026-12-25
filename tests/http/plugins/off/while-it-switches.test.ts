// The moment of the switch: a call while the reload still runs, a body that was still coming in, a plugin whose dependency
// went off, the MCP side of the same plugin, and the plugin's own server process.
import { afterEach, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { savePluginChoice } from '@/catalog/state.ts';
import { setServedRuntime } from '@/plugins/served-runtime.ts';
import { handlePluginSet } from '@/tools/plugins.ts';
import { enablePluginServers } from '@tests/helpers/plugin-servers.ts';
import { callTool, listNames, mcpApp, openSession, proxyEnv } from '@tests/mcp/support/mcp-http.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { NAME, offKit, type OffKit } from './kit.ts';

let kit: OffKit;
const undo: Array<() => unknown> = [];
afterEach(async () => { for (const step of undo.splice(0).reverse()) await step(); await kit.close(); });

test('a call that comes in while the switch is still reloading is refused', async () => {
  kit = await offKit({}, true); // its destroy hook takes 400 ms
  let done = false;
  const switching = kit.set(`/api/plugins/catalog/${NAME}`, { enabled: false }).then((res) => { done = true; return res; });
  await Bun.sleep(100);
  expect(done).toBe(false);
  expect((await kit.ask('GET', '/api/zz-switch/get')).status).toBe(404);
  expect((await switching).status).toBe(200);
  expect(kit.ran()).toBe(0);
});

test('a request whose body was still coming in when the plugin went off does not reach it', async () => {
  kit = await offKit();
  const body = new ReadableStream({
    async start(controller) {
      controller.enqueue(new TextEncoder().encode('{"a":'));
      await Bun.sleep(150);
      controller.enqueue(new TextEncoder().encode('1}'));
      controller.close();
    },
  });
  const asked = kit.ask('POST', '/api/zz-switch/get', { body, headers: { 'content-type': 'application/json' }, duplex: 'half' } as RequestInit);
  await Bun.sleep(30);
  savePluginChoice(NAME, { enabled: false });
  expect([(await asked).status, kit.ran()]).toEqual([404, 0]);
});

test('a plugin whose dependency is switched off is off too', async () => {
  kit = await offKit();
  pluginDir(kit.root, 'zz-needs', { depends: [NAME], apiRoutes: [{ path: '/api/zz-needs', methods: ['GET'], handler: 'default' }] });
  await kit.runtime.reload();
  expect((await kit.ask('GET', '/api/zz-needs')).status).toBe(200);
  savePluginChoice(NAME, { enabled: false });
  expect((await kit.ask('GET', '/api/zz-needs')).status).toBe(404);
});

test('/mcp: the tool leaves an open session, and a call to it runs nothing', async () => {
  kit = await offKit();
  undo.push(proxyEnv()); // no embedded database for the MCP server
  const app = mcpApp({ runtimeRef: kit.ref });
  const session = await openSession(app);
  expect(await listNames(app, session)).toContain('zz_switch_tool');
  expect((await callTool(app, session, 'zz_switch_tool')).isError).toBeFalsy();
  expect(kit.ran()).toBe(1);
  savePluginChoice(NAME, { enabled: false });
  expect(await listNames(app, session)).not.toContain('zz_switch_tool');
  expect((await callTool(app, session, 'zz_switch_tool')).isError).toBe(true);
  expect(await kit.runtime.callMcpTool('zz_switch_tool', {})).toMatchObject({ ok: false });
  expect(kit.runtime.menu).toEqual([]);
  expect(kit.ran()).toBe(1);
});

test('its server process ends with the switch, also from the MCP tool inside the server', async () => {
  undo.push(enablePluginServers());
  kit = await offKit();
  setServedRuntime(kit.ref);
  undo.push(() => setServedRuntime(undefined));
  const { pid } = await (await kit.ask('GET', `/api/plugins/${NAME}/server/ping`)).json() as { pid: number };
  const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  expect(alive()).toBe(true);
  const said = await handlePluginSet({ name: NAME, enabled: false });
  expect(JSON.parse(said.content[0].text!)).toMatchObject({ ok: true, reloaded: true });
  for (let i = 0; i < 40 && alive(); i += 1) await Bun.sleep(50);
  expect(alive()).toBe(false);
  expect((await kit.ask('GET', `/api/plugins/${NAME}/server/ping`)).status).toBe(404);
}, 15_000);

test('a timer of another plugin cannot call it once it is off', async () => {
  kit = await offKit();
  pluginDir(kit.root, 'zz-timer', { depends: [NAME], host: { needs: ['plugins'] }, lifecycle: { init: 'init' } },
    `export const init = (ctx) => { globalThis.zzTick = () => ctx.host.plugins.call('${NAME}', 'hit'); return { ok: true }; };\n`);
  await kit.runtime.reload();
  await kit.runtime.init();
  const tick = (globalThis as unknown as { zzTick: () => Promise<unknown> }).zzTick;
  expect([await tick(), kit.ran()]).toEqual([expect.objectContaining({ ok: true }), 1]);
  savePluginChoice(NAME, { enabled: false });
  expect([await tick(), kit.ran()]).toEqual([expect.objectContaining({ ok: false }), 1]);
});

test('a plugin.json that starts with a byte order mark answers and switches like any other', async () => {
  kit = await offKit();
  const file = join(pluginDir(kit.root, 'zz-bom', { apiRoutes: [{ path: '/api/zz-bom', methods: ['GET'], handler: 'default' }] }), 'plugin.json');
  writeFileSync(file, `\uFEFF${readFileSync(file, 'utf8')}`);
  await kit.runtime.reload();
  expect((await kit.ask('GET', '/api/zz-bom')).status).toBe(200);
  expect(kit.runtime.pluginStatuses().map((plugin) => plugin.name)).toContain('zz-bom');
  savePluginChoice('zz-bom', { enabled: false });
  expect((await kit.ask('GET', '/api/zz-bom')).status).toBe(404);
});

test('a plugin that needs a built-in one goes off with it, and the status list leaves out a plugin that is off', async () => {
  kit = await offKit();
  pluginDir(kit.root, 'zz-on-builtin', { depends: ['pulse'], apiRoutes: [{ path: '/api/zz-on-builtin', methods: ['GET'], handler: 'default' }] });
  await kit.runtime.reload();
  const statuses = () => kit.runtime.pluginStatuses().map((plugin) => plugin.name);
  expect((await kit.ask('GET', '/api/zz-on-builtin')).status).toBe(200);
  expect(statuses()).toContain(NAME);
  savePluginChoice('pulse', { enabled: false });
  expect((await kit.ask('GET', '/api/zz-on-builtin')).status).toBe(404);
  savePluginChoice(NAME, { enabled: false });
  expect(statuses()).not.toContain(NAME);
});
