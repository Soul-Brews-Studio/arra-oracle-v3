import { afterAll, beforeAll, expect, test } from 'bun:test';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { stopUnifiedPluginServers } from '@/plugins/unified-server.ts';
import { Elysia } from 'elysia';
import { cleanup, createFixture, gone, recorded } from './_harness.ts';

// #3155: ensureServer had no in-flight guard. Several first requests at once each spawned a process and only the last one was kept in
// `running`, so the others were never stopped.
const fx = createFixture('concurrent', 'plugins', false);
const previous = process.env.ARRA_PLUGIN_SERVERS;
beforeAll(() => { process.env.ARRA_PLUGIN_SERVERS = 'on'; });
afterAll(async () => {
  await stopUnifiedPluginServers();
  cleanup(fx);
  if (previous === undefined) delete process.env.ARRA_PLUGIN_SERVERS; else process.env.ARRA_PLUGIN_SERVERS = previous;
});

test('six simultaneous first requests start one server, and stopping it leaves none', async () => {
  const runtime = await loadUnifiedPlugins({ dirs: [fx.pluginsDir] });
  const app = new Elysia();
  for (const route of runtime.routes) app.use(route as any);
  const url = `http://localhost/api/plugins/${fx.pluginName}/server/anything`;
  const answers = await Promise.all(Array.from({ length: 6 }, () => app.handle(new Request(url))));
  expect(answers.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
  const rows = recorded(fx);
  expect(rows.length).toBe(1);
  await stopUnifiedPluginServers(runtime.servers);
  expect(await gone([rows[0]!.pid, rows[0]!.ppid])).toBe(true);
}, 30_000);
