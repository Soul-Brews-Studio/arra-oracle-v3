// The Tailscale identity headers count only from a loopback peer (tailscale serve): from any other peer, or with no peer stamp, they are ignored.
import { expect, test } from 'bun:test';
import { tailscaleIdentity } from '@/connect/identity.ts';

const headers = (peer: string | null) => new Headers({ ...(peer ? { 'x-arra-peer-ip': peer } : {}), 'tailscale-user-login': 'ann@acme.test', 'tailscale-user-name': 'Ann Lee' });

test('from a loopback peer the login and the name are the identity', () => {
  for (const peer of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) expect(tailscaleIdentity(headers(peer), {})).toEqual({ login: 'ann@acme.test', name: 'Ann Lee', source: 'tailscale' });
});

test('from a LAN, tailnet or public peer the same headers are ignored: anonymous', () => {
  for (const peer of ['192.168.1.20', '100.101.102.103', '203.0.113.9']) expect(tailscaleIdentity(headers(peer), {})).toBeNull();
});

test('with no peer stamp (the request did not come through the server) it is anonymous', () => {
  expect(tailscaleIdentity(headers(null), {})).toBeNull();
});

test('no login header is anonymous even from loopback; no name header falls back to the login', () => {
  expect(tailscaleIdentity(new Headers({ 'x-arra-peer-ip': '127.0.0.1' }), {})).toBeNull();
  expect(tailscaleIdentity(new Headers({ 'x-arra-peer-ip': '127.0.0.1', 'tailscale-user-login': 'ann@acme.test' }), {})?.name).toBe('ann@acme.test');
});
