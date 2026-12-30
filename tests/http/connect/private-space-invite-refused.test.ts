// A private space takes no Connect invite, even from an admin holding its token (#3374).
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { asMaster, call, connect, resetConnectTables } from '@tests/connect/kit';
import { setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
beforeEach(resetConnectTables);
afterEach(() => undo());

test('POST /api/connect/invites in relic is a 403; in default it works', async () => {
  undo = setEnv({ ORACLE_TENANT_TOKENS: 'relic=relic-secret' });
  const headers = { ...asMaster(), 'X-Oracle-Tenant': 'relic', 'X-Oracle-Tenant-Token': 'relic-secret' };
  const refused = await call(connect(), 'POST', '/api/connect/invites', { headers, body: {} });
  expect(refused.status).toBe(403);
  expect(refused.body.error).toContain('private space');
  expect((await call(connect(), 'POST', '/api/connect/invites', { headers: asMaster(), body: {} })).status).toBe(200);
});
