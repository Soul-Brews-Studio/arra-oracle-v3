// #3316 decision: where ORACLE_TENANT_TOKENS has a token for `default` (or the `*` entry), a request with no tenant header
// is treated exactly like `X-Oracle-Tenant: default`: it shows that token or gets the same 400. Where no token covers
// `default`, a no-header read works as before. Through the real tenant-fetch layer (src/middleware/chain.ts).
import { afterEach, expect, test } from 'bun:test';
import { ask } from '@tests/_support/all-spaces-kit.ts';

const saved = process.env.ORACLE_TENANT_TOKENS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });

for (const config of ['default=default-token', '*=default-token']) {
  test(`${config}: no header and no token is refused like X-Oracle-Tenant: default`, async () => {
    process.env.ORACLE_TENANT_TOKENS = config;
    const bare = await ask('/api/list');
    const named = await ask('/api/list', { 'X-Oracle-Tenant': 'default' });
    expect(bare.status).toBe(400);
    expect(bare).toEqual(named);
    expect(bare.body.error).toBe('tenant token required');
    expect((await ask('/api/search?q=x')).status).toBe(400);
    expect((await ask('/api/list', { 'X-Oracle-Tenant-Token': 'wrong' })).body.error).toBe('invalid tenant token');
  });

  test(`${config}: no header with the token reads the default tenant (what Studio sends)`, async () => {
    process.env.ORACLE_TENANT_TOKENS = config;
    const { status, body } = await ask('/api/list?limit=50', { 'X-Oracle-Tenant-Token': 'default-token' });
    expect(status).toBe(200);
    expect(body.total).toBe(8);
  });
}

test('no token covers default: a no-header read works as before', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token';
  expect((await ask('/api/list')).status).toBe(200);
  delete process.env.ORACLE_TENANT_TOKENS;
  expect((await ask('/api/list')).status).toBe(200);
});
