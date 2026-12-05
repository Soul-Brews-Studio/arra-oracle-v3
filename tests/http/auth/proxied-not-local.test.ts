/** Behind `tailscale serve` every request reaches arra from 127.0.0.1; the client is in X-Forwarded-For. */
import { expect, test } from 'bun:test';
import { isLocalNetwork, remoteAddress } from '../../../src/routes/auth/session.ts';

const server = (address: string) => ({ requestIP: () => ({ address }) });
const req = (headers: Record<string, string> = {}) => new Request('http://x/', { headers });

test('a tailnet client forwarded by a local proxy is not local', () => {
  expect(remoteAddress(server('127.0.0.1'), req({ 'x-forwarded-for': '100.111.101.21' }))).toBe('100.111.101.21');
  expect(isLocalNetwork(server('127.0.0.1'), req({ 'x-forwarded-for': '100.111.101.21' }))).toBe(false);
});

test('a direct localhost request is still local', () => {
  expect(isLocalNetwork(server('127.0.0.1'), req())).toBe(true);
});

test('X-Forwarded-For from a non-loopback peer is ignored (it could be forged)', () => {
  expect(remoteAddress(server('100.64.0.5'), req({ 'x-forwarded-for': '127.0.0.1' }))).toBe('100.64.0.5');
});

test('the stamped socket address wins: a rewritten /api/v1 request keeps its real client', () => {
  // requestIP() is null on the Request the v1 rewrite makes; the old fallback called that 127.0.0.1
  const r = req({ 'x-arra-peer-ip': '100.111.101.21' });
  expect(remoteAddress({ requestIP: () => null }, r)).toBe('100.111.101.21');
  expect(isLocalNetwork({ requestIP: () => null }, r)).toBe(false);
});
