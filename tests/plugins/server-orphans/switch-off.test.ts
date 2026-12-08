import { afterAll, beforeAll, expect, test } from 'bun:test';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { startUnifiedPluginServers } from '@/plugins/unified-server.ts';
import { pluginServersEnabled } from '@/plugins/server-guard.ts';
import { Elysia } from 'elysia';
import { cleanup, createFixture, recorded, sleep } from './_harness.ts';

// #3155: tests and tools that boot the app must not start plugin servers unless they ask. ARRA_PLUGIN_SERVERS=off covers the boot
// start and the first-request start.
const fx = createFixture('off', 'plugins', true);
const previous = process.env.ARRA_PLUGIN_SERVERS;
beforeAll(() => { process.env.ARRA_PLUGIN_SERVERS = 'off'; });
afterAll(() => {
  cleanup(fx);
  if (previous === undefined) delete process.env.ARRA_PLUGIN_SERVERS; else process.env.ARRA_PLUGIN_SERVERS = previous;
});

test('the switch is read as off for 0, off, false, no, none and on when unset or on', () => {
  for (const value of ['0', 'off', 'OFF', 'false', 'no', 'none']) expect(pluginServersEnabled({ ARRA_PLUGIN_SERVERS: value })).toBe(false);
  for (const value of [undefined, '', '1', 'on', 'true']) expect(pluginServersEnabled({ ARRA_PLUGIN_SERVERS: value })).toBe(true);
});

test('with the switch off nothing starts at boot and a first request answers 503', async () => {
  const runtime = await loadUnifiedPlugins({ dirs: [fx.pluginsDir] });
  expect(runtime.servers.length).toBe(1);
  const servers = await startUnifiedPluginServers(runtime.servers);
  expect(servers.started).toBe(0);
  const app = new Elysia();
  for (const route of runtime.routes) app.use(route as any);
  const res = await app.handle(new Request(`http://localhost/api/plugins/${fx.pluginName}/server/health`));
  expect(res.status).toBe(503);
  expect(await res.json()).toMatchObject({ ok: false, plugin: fx.pluginName });
  await sleep(300);
  expect(recorded(fx)).toEqual([]);
});
