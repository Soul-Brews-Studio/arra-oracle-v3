/**
 * WS /api/ping/ws: the header chip's ping socket. It says "pong" when it opens and after every message, so the
 * Studio checks liveness with one open socket instead of a fetch every few seconds. GET /api/ping is unchanged.
 */
import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import pingWs, { upgradePingSocket } from '../../../src/routes/health/ping-ws.ts';
import { pingSocketUrl, createPingSocket } from '../../../frontend/src/api/ping-socket.ts';

const app = new Elysia().use(pingWs).listen({ port: 0, hostname: '127.0.0.1' });
const base = `http://127.0.0.1:${app.server!.port}`;
afterAll(() => app.stop());

test('the socket says pong on open and answers every message with pong', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${app.server!.port}/api/ping/ws`);
  const got: string[] = [];
  await new Promise<void>((resolve, reject) => {
    ws.onmessage = (e) => { got.push(String(e.data)); if (got.length === 1) ws.send('ping'); else { ws.close(); resolve(); } };
    ws.onerror = () => reject(new Error('socket error'));
  });
  expect(got).toEqual(['pong', 'pong']);
});

test('the Studio client pings through one socket, and says false when nothing answers', async () => {
  const live = createPingSocket(pingSocketUrl('/api', base));
  expect(await live.ping(2000)).toBe(true);
  expect(await live.ping(2000)).toBe(true);
  live.close();
  const dead = createPingSocket('ws://127.0.0.1:9/api/ping/ws');
  expect(await dead.ping(500)).toBe(false);
});

test('the socket URL follows the API base: relative, absolute, https', () => {
  expect(pingSocketUrl('/api', 'http://127.0.0.1:3000/map')).toBe('ws://127.0.0.1:3000/api/ping/ws');
  expect(pingSocketUrl('https://mba.wg:47778/api', 'http://x/')).toBe('wss://mba.wg:47778/api/ping/ws');
});

test('the live server upgrades only a WebSocket request for the ping path, at its edge', () => {
  const seen: Request[] = [];
  const server = { upgrade: (r: Request) => { seen.push(r); return true; } };
  const ws = (path: string) => new Request(`http://arra.local${path}`, { headers: { upgrade: 'websocket' } });
  expect(upgradePingSocket(ws('/api/ping/ws'), server)).toBe(true);
  expect(upgradePingSocket(ws('/api/v1/ping/ws'), server)).toBe(true);
  expect(upgradePingSocket(ws('/api/stats'), server)).toBe(false);
  expect(upgradePingSocket(new Request('http://arra.local/api/ping/ws'), server)).toBe(false);
  expect(upgradePingSocket(ws('/api/ping/ws'), undefined)).toBe(false);
  expect(seen).toHaveLength(2);
});
