// A person cannot mint their own Connect token in a private space (#3374).
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { asLogin, call, connect, resetConnectTables } from '@tests/connect/kit';
import { db, memberTokens } from '@/db/index.ts';
import { setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
beforeEach(resetConnectTables);
afterEach(() => undo());

test('POST /api/connect/token in relic is a 403 and mints nothing', async () => {
  undo = setEnv({ ORACLE_TENANT_TOKENS: 'relic=relic-secret' });
  const headers = { ...asLogin('boss@acme.test'), 'X-Oracle-Tenant': 'relic', 'X-Oracle-Tenant-Token': 'relic-secret' };
  const refused = await call(connect(), 'POST', '/api/connect/token', { headers, body: {} });
  expect(refused.status).toBe(403);
  expect(db.select().from(memberTokens).all()).toHaveLength(0);
});
