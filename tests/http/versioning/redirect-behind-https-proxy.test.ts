/** Behind `tailscale serve --https`, the legacy /api -> /api/v1 redirect must stay on https. */
import { expect, test } from 'bun:test';
import { handleApiVersionedRequest } from '../../../src/middleware/api-version.ts';

const next = async () => new Response('app');
const proxied = (peer: string) => new Request('http://127.0.0.1:47944/api/auth/status?x=1', {
  headers: { 'x-arra-peer-ip': peer, 'x-forwarded-proto': 'https', 'x-forwarded-host': 'm5.example.ts.net:47945' },
});

test('a request a local proxy forwarded is redirected to the address the browser used', async () => {
  const res = await handleApiVersionedRequest(proxied('127.0.0.1'), next);
  expect(res.status).toBe(308);
  expect(res.headers.get('location')).toBe('https://m5.example.ts.net:47945/api/v1/auth/status?x=1');
});

test('forwarded headers from a remote client are ignored', async () => {
  const res = await handleApiVersionedRequest(proxied('100.64.0.9'), next);
  expect(res.headers.get('location')).toBe('http://127.0.0.1:47944/api/v1/auth/status?x=1');
});
