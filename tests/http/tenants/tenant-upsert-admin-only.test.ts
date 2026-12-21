// POST /api/tenants creates or renames a space, and its answer for a private id differs from an unused one: admins only, same answer for both.
import { expect, test } from 'bun:test';
import { createTenantsApi } from '@/routes/tenants/index.ts';
import { MASTER, asLogin, asMaster } from '@tests/connect/kit.ts';

const ENV = { ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_PRIVATE_SPACES: 'relic', ORACLE_TENANT_TOKENS: '{"acme":"acme-secret"}' };
const api = createTenantsApi(ENV);
const post = async (id: string, headers: Record<string, string> = {}) => {
  const res = await api.handle(new Request('http://local/api/tenants', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ id }) }));
  return { status: res.status, text: await res.text() };
};

test('a space token gets the same 403 for a private id and for an unused id', async () => {
  const hdr = { 'x-oracle-tenant-token': 'acme-secret' };
  const priv = await post('relic', hdr);
  const free = await post('never-used-space', hdr);
  expect(priv.status).toBe(403);
  expect(free.status).toBe(403);
  expect(priv.text).toBe(free.text);
});

test('no credential is 401 for both ids, with one answer', async () => {
  const priv = await post('relic');
  const free = await post('never-used-space');
  expect([priv.status, free.status]).toEqual([401, 401]);
  expect(priv.text).toBe(free.text);
});

test('the master token creates a tenant', async () => {
  const res = await post('admin-made-space', asMaster());
  expect(res.status).toBe(200);
  expect(JSON.parse(res.text).tenant.id).toBe('admin-made-space');
});

test('an admin login creates a tenant', async () => {
  expect((await post('admin-login-space', asLogin('boss@acme.test'))).status).toBe(200);
});

test('GET /api/tenants is untouched: no credential needed', async () => {
  const res = await api.handle(new Request('http://local/api/tenants'));
  expect(res.status).toBe(200);
});
