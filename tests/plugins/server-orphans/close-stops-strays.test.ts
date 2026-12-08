import { afterAll, beforeAll, expect, test } from 'bun:test';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { closePluginServers } from '@/plugins/unified-server.ts';
import { Elysia } from 'elysia';
import { cleanup, createFixture, firstRecorded, gone } from './_harness.ts';

// #3155: shutdown stopped only the plugins of the CURRENT runtime. A server a late request of a replaced runtime had started (its
// plugin dropped by a reload) was in nobody's list and stayed. closePluginServers stops whatever is running and refuses new starts.
const fx = createFixture('strays', 'plugins', false);
const previous = process.env.ARRA_PLUGIN_SERVERS;
beforeAll(() => { process.env.ARRA_PLUGIN_SERVERS = 'on'; });
afterAll(() => {
  cleanup(fx);
  if (previous === undefined) delete process.env.ARRA_PLUGIN_SERVERS; else process.env.ARRA_PLUGIN_SERVERS = previous;
});

test('closing stops a server nobody lists, and a later request cannot start another', async () => {
  const runtime = await loadUnifiedPlugins({ dirs: [fx.pluginsDir] });
  const app = new Elysia();
  for (const route of runtime.routes) app.use(route as any);
  const url = `http://localhost/api/plugins/${fx.pluginName}/server/health`;
  expect((await app.handle(new Request(url))).status).toBe(200);
  const { pid, ppid } = await firstRecorded(fx);

  await closePluginServers(); // no list passed: this is what a shutdown does
  expect(await gone([pid, ppid])).toBe(true);

  const late = await app.handle(new Request(url));
  expect(late.status).toBe(503);
  expect(await late.json()).toMatchObject({ ok: false, error: 'server is shutting down' });
}, 30_000);
