// The token is minted for the current company space (X-Oracle-Tenant, default "default"); the lists are per space.
import { beforeEach, expect, test } from 'bun:test';
import { memberForToken } from '@/connect/store.ts';
import { asLogin, asMaster, call, connect, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('X-Oracle-Tenant picks the space; a person can hold one live token in each', async () => {
  const acme = await mintFor('ann@acme.test', { 'x-oracle-tenant': 'acme' });
  const plain = await mintFor('ann@acme.test');
  expect(memberForToken(acme)?.tenantId).toBe('acme');
  expect(memberForToken(plain)?.tenantId).toBe('default');
  expect(memberForToken(acme)).not.toBeNull(); // the default-space mint did not revoke the acme one
});

test('the member list and /me show one space only', async () => {
  await mintFor('ann@acme.test', { 'x-oracle-tenant': 'acme' });
  await mintFor('bob@acme.test');
  const list = (tenant?: string) => call(connect(), 'GET', '/api/connect/members', { headers: { ...asMaster(), ...(tenant ? { 'x-oracle-tenant': tenant } : {}) } });
  expect((await list('acme')).body.members.map((m: { login: string }) => m.login)).toEqual(['ann@acme.test']);
  expect((await list()).body.members.map((m: { login: string }) => m.login)).toEqual(['bob@acme.test']);
  const me = await call(connect(), 'GET', '/api/connect/me', { headers: { ...asLogin('ann@acme.test'), 'x-oracle-tenant': 'acme' } });
  expect(me.body).toMatchObject({ tenant: 'acme', identity: { login: 'ann@acme.test' } });
  expect(me.body.tokens).toHaveLength(1);
});

test('a bad tenant header is a 400', async () => {
  expect((await call(connect(), 'GET', '/api/connect/me', { headers: { ...asLogin('ann@acme.test'), 'x-oracle-tenant': '../x' } })).status).toBe(400);
});
