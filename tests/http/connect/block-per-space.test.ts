// A block is per company space: removed from one space, a person still connects to another.
import { beforeEach, expect, test } from 'bun:test';
import { asLogin, asMaster, call, connect, memberIdOf, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('blocked in "default", Ann still mints in "acme"', async () => {
  await mintFor('ann@acme.test');
  await call(connect(), 'POST', `/api/connect/members/${await memberIdOf('ann@acme.test')}/revoke`, { headers: asMaster(), body: {} });
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: asLogin('ann@acme.test'), body: {} })).status).toBe(403);
  const acme = await call(connect(), 'POST', '/api/connect/token', { headers: { ...asLogin('ann@acme.test'), 'x-oracle-tenant': 'acme' }, body: {} });
  expect(acme.status).toBe(200);
  expect(acme.body.tenant).toBe('acme');
});
