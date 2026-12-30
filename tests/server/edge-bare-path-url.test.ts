// With a missing, empty or malformed Host, Bun hands request.url as a bare path. The two checks that run at the server edge before
// the fetch chain (src/server.ts) must not throw on it: they step aside, and the chain's routed-path layer answers 400 (#3388).
import { expect, test } from 'bun:test';
import { drainingResponseFor } from '@/lifecycle/shutdown.ts';
import { createRoutedPathFetch } from '@/middleware/routed-path.ts';
import { upgradePingSocket } from '@/routes/health/ping-ws.ts';

const bare = (url: string, headers: Record<string, string> = {}) => ({ url, method: 'GET', headers: new Headers(headers) }) as unknown as Request;
const BARE_URLS = ['/x', '/api/ping/ws', '/x/api/health', ''];

test('the ping-socket upgrade check does not upgrade, and does not throw, on a bare-path URL', () => {
  let upgraded = 0;
  const server = { upgrade: () => { upgraded++; return true; } };
  for (const url of BARE_URLS) expect([url, upgradePingSocket(bare(url, { upgrade: 'websocket' }), server)]).toEqual([url, false]);
  expect(upgraded).toBe(0);
  expect(upgradePingSocket(new Request('http://local/api/ping/ws', { headers: { upgrade: 'websocket' } }), server)).toBe(true);
});

test('the draining check leaves a bare-path URL to the chain, and does not throw', () => {
  for (const url of BARE_URLS) expect([url, drainingResponseFor(bare(url), { draining: true })]).toEqual([url, null]);
  expect(drainingResponseFor(new Request('http://local/api/search'), { draining: true })?.status).toBe(503);
});

test('the chain then answers the bare-path URL 400', async () => {
  const fetch = createRoutedPathFetch(() => new Response('routed'));
  for (const url of BARE_URLS) expect([url, (await fetch(bare(url))).status]).toEqual([url, 400]);
});
