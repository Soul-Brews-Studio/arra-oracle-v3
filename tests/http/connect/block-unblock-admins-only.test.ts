// Only an admin may unblock: the blocked person cannot lift their own block, and a cross-site post is refused before anything.
import { beforeEach, expect, test } from 'bun:test';
import { asLogin, asMaster, call, connect, memberIdOf, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('Ann cannot unblock herself; a cross-site unblock by an admin is refused; she stays blocked', async () => {
  await mintFor('ann@acme.test');
  const id = await memberIdOf('ann@acme.test');
  await call(connect(), 'POST', `/api/connect/members/${id}/revoke`, { headers: asMaster(), body: {} });
  expect((await call(connect(), 'POST', `/api/connect/members/${id}/unblock`, { headers: asLogin('ann@acme.test'), body: {} })).status).toBe(403);
  const crossSite = await call(connect(), 'POST', `/api/connect/members/${id}/unblock`, { headers: { ...asLogin('boss@acme.test'), 'sec-fetch-site': 'cross-site' }, body: {} });
  expect(crossSite.status).toBe(403);
  expect(crossSite.body.error).toContain('another site');
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: asLogin('ann@acme.test'), body: {} })).status).toBe(403);
});
