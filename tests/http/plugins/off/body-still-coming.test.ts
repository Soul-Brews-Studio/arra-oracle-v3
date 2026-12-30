// Over a real socket, with a Content-Length: nothing in core reads such a body first, so the plugin can go off while it is still coming in.
import { afterEach, expect, test } from 'bun:test';
import { savePluginChoice } from '@/catalog/state.ts';
import { enablePluginServers } from '@tests/helpers/plugin-servers.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { NAME, offKit } from './kit.ts';

const undo: Array<() => unknown> = [];
afterEach(async () => { for (const step of undo.splice(0).reverse()) await step(); });

async function overSocket(port: number, path: string, between: () => void): Promise<string> {
  let got = '';
  const ended = Promise.withResolvers<void>();
  const socket = await Bun.connect({ hostname: '127.0.0.1', port, socket: { data: (_s, data) => { got += data.toString(); }, close: () => ended.resolve(), error: () => ended.resolve() } });
  socket.write(`POST ${path} HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 7\r\nConnection: close\r\n\r\n{"a"`);
  await Bun.sleep(150);
  between();
  socket.write(':1}');
  await Promise.race([ended.promise, Bun.sleep(5_000)]);
  socket.end();
  return got.split(' ')[1] ?? 'nothing';
}

for (const [kind, path] of [['route', '/api/zz-switch/get'], ['proxy', '/api/zz-switch/proxy/x'], ['server', `/api/plugins/${NAME}/server/x`]] as const) test(`a ${kind}: on it answers, switched off in the middle it is not reached`, async () => {
  const kit = await offKit({ server: { command: 'bun', args: ['server.ts'], autostart: false } });
  undo.push(() => kit.close(), enablePluginServers());
  let hits = 0;
  const target = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: async (req) => { hits += 1; return Response.json(await req.json()); } });
  undo.push(() => target.stop(true), setEnv({ ZZ_PROXY: `http://127.0.0.1:${target.port}` }));
  const front = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => kit.app.fetch(req) });
  undo.push(() => front.stop(true));
  expect(await overSocket(front.port!, path, () => {})).toBe('200');
  const [ran, before] = [kit.ran(), hits];
  expect(await overSocket(front.port!, path, () => savePluginChoice(NAME, { enabled: false }))).toBe('404');
  expect([kit.ran(), hits]).toEqual([ran, before]);
}, 15_000);
