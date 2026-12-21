// A per-tenant API key (ORACLE_TENANT_API_KEYS) belongs to one space: it never reads every space (#3299), even on a
// server with no tenant tokens.
import { afterEach, expect, test } from 'bun:test';
import { ask, EVERYTHING } from '@tests/_support/all-spaces-kit.ts';
import { PINNED_REFUSAL } from '@/middleware/all-spaces.ts';

const saved = process.env.ORACLE_TENANT_API_KEYS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_API_KEYS; else process.env.ORACLE_TENANT_API_KEYS = saved; });

test('a tenant API key, as X-API-Key or as Bearer, is refused all spaces with 403', async () => {
  process.env.ORACLE_TENANT_API_KEYS = 'cedar=cedar-api-key';
  for (const headers of [{ 'X-API-Key': 'cedar-api-key' }, { authorization: 'Bearer cedar-api-key' }]) {
    const { status, body } = await ask('/api/list', { ...EVERYTHING, ...headers });
    expect(status).toBe(403);
    expect(body.error).toBe(PINNED_REFUSAL);
  }
  expect((await ask('/api/list', { 'X-API-Key': 'cedar-api-key' })).status).toBe(200);
});
