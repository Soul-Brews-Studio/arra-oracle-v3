// POST /api/tenants stores a space under its lowercased id: another case of an id is never a second space (#3388).
import { expect, test } from 'bun:test';
import { createTenantsApi } from '@/routes/tenants/index.ts';
import { MASTER, asMaster } from '@tests/connect/kit.ts';

const api = createTenantsApi({ ORACLE_MCP_HTTP_TOKEN: MASTER });
const post = async (id: string) => {
  const res = await api.handle(new Request('http://local/api/tenants', { method: 'POST', headers: { 'content-type': 'application/json', ...asMaster() }, body: JSON.stringify({ id }) }));
  return { status: res.status, body: await res.json() as any };
};

test('Case-Space and case-space are one tenant row, id case-space', async () => {
  const mixed = await post('Case-Space');
  expect(mixed.status).toBe(200);
  expect(mixed.body.tenant.id).toBe('case-space');
  expect((await post('case-space')).body.tenant.id).toBe('case-space');
  const list = await (await api.handle(new Request('http://local/api/tenants'))).json() as any;
  const ids = JSON.stringify(list);
  expect(ids).toContain('case-space');
  expect(ids).not.toContain('Case-Space');
});
