// ARRA_API_KEY is the REST master key (the one api-key-auth checks): with per-tenant tokens configured, its holder
// still reads every space (#3299), so Studio's Everything works for the owner. A wrong key is still refused.
import { afterEach, expect, test } from 'bun:test';
import { askFull, EVERYTHING } from '@tests/_support/all-spaces-kit.ts';

const saved = { key: process.env.ARRA_API_KEY, tokens: process.env.ORACLE_TENANT_TOKENS };
afterEach(() => {
  for (const [name, value] of [['ARRA_API_KEY', saved.key], ['ORACLE_TENANT_TOKENS', saved.tokens]] as const) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});

test('the ARRA_API_KEY holder reads every space when tenant tokens are set', async () => {
  process.env.ARRA_API_KEY = 'the-rest-key';
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token,blue-river=blue-token';
  const ok = await askFull('/api/v1/list?limit=50', { ...EVERYTHING, authorization: 'Bearer the-rest-key' });
  expect(ok.status).toBe(200);
  for (const tenant of ['"blue-river"', '"cedar"']) expect(ok.text).toContain(tenant);
  expect((await askFull('/api/v1/list', { ...EVERYTHING, authorization: 'Bearer not-the-key' })).status).toBe(401);
});
