// POST /api/tenants cannot touch a private space it is not inside: 404, row unchanged (#3383).
import { expect, test } from 'bun:test';
import { ask, dbMod } from '@tests/_support/private-space-kit.ts';

const post = (headers: Record<string, string>) => ask('/api/tenants', { 'content-type': 'application/json', ...headers }, {
  method: 'POST', body: JSON.stringify({ id: 'relic', name: 'hacked', status: 'disabled' }),
});

test('no header and another tenant: 404, relic row unchanged', async () => {
  for (const headers of [{}, { 'X-Oracle-Tenant': 'acme' }]) {
    const res = await post(headers);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Tenant not found' });
  }
  const row = dbMod.sqlite.prepare("SELECT name, status FROM tenants WHERE id = 'relic'").get() as any;
  expect(row).toEqual({ name: 'relic', status: 'active' });
});
