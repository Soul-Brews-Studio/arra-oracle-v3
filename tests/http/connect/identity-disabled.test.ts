// ARRA_TRUST_TAILSCALE_IDENTITY=0 switches the identity headers off, even from loopback.
import { expect, test } from 'bun:test';
import { tailscaleIdentity } from '@/connect/identity.ts';
import { asLogin, call, connect, ENV, resetConnectTables } from '@tests/connect/kit';

test('with the switch at 0 the headers are ignored', () => {
  const headers = new Headers(asLogin('ann@acme.test'));
  expect(tailscaleIdentity(headers, {})?.login).toBe('ann@acme.test');
  expect(tailscaleIdentity(headers, { ARRA_TRUST_TAILSCALE_IDENTITY: '0' })).toBeNull();
  expect(tailscaleIdentity(headers, { ARRA_TRUST_TAILSCALE_IDENTITY: '1' })?.login).toBe('ann@acme.test');
});

test('and a mint through the route is then a 401', async () => {
  resetConnectTables();
  const app = connect({ ...ENV, ARRA_TRUST_TAILSCALE_IDENTITY: '0' });
  expect((await call(app, 'POST', '/api/connect/token', { headers: asLogin('ann@acme.test'), body: {} })).status).toBe(401);
  expect((await call(app, 'GET', '/api/connect/me', { headers: asLogin('ann@acme.test') })).body.identity).toBeNull();
});
