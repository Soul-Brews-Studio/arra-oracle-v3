// Inside its own private space (with its token) a tenant upsert still works (#3383).
import { afterEach, expect, test } from 'bun:test';
import { ask, RELIC, setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('relic with its token: 200 and the row updates', async () => {
  undo = setEnv({ ORACLE_TENANT_TOKENS: 'relic=relic-secret' });
  const res = await ask('/api/tenants', { ...RELIC, 'X-Oracle-Tenant-Token': 'relic-secret', 'content-type': 'application/json' }, {
    method: 'POST', body: JSON.stringify({ id: 'relic', name: 'relic renamed' }),
  });
  expect(res.status).toBe(200);
  expect(res.body.tenant.name).toBe('relic renamed');
});
