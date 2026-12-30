// A member token (src/connect) is pinned to one space: even with write scope it may not administer the store.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { ADMIN_ENV, write } from './admin-kit.ts';
import { mintFor, resetConnectTables } from '@tests/connect/kit.ts';

beforeAll(resetConnectTables);
afterAll(resetConnectTables);

test('a member token as Bearer is 403 on a write', async () => {
  const token = await mintFor('member@acme.test');
  const res = await write(ADMIN_ENV, { authorization: `Bearer ${token}` });
  expect(res.status).toBe(403);
  expect(res.body.error).toContain('member token');
});
