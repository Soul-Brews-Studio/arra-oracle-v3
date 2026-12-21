// The all-spaces read (#3299) through the whole server chain, not the tenant-fetch layer alone: an open server
// answers GET /api/list with every space; with ARRA_API_KEY set, a caller with no key gets the 401 of api-key-auth,
// never the all-spaces 403, so it learns nothing about the spaces on the server.
import { afterEach, expect, test } from 'bun:test';
import { askFull, EVERYTHING } from '@tests/_support/all-spaces-kit.ts';

const saved = { key: process.env.ARRA_API_KEY, tokens: process.env.ORACLE_TENANT_TOKENS };
afterEach(() => {
  for (const [name, value] of [['ARRA_API_KEY', saved.key], ['ORACLE_TENANT_TOKENS', saved.tokens]] as const) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});

test('an open server answers an all-spaces GET /api/list through the full chain', async () => {
  delete process.env.ARRA_API_KEY;
  delete process.env.ORACLE_TENANT_TOKENS;
  const { status, text } = await askFull('/api/v1/list?limit=50', EVERYTHING);
  expect(status).toBe(200);
  for (const tenant of ['"default"', '"blue-river"', '"cedar"']) expect(text).toContain(tenant);
});

test('with ARRA_API_KEY set, an unauthenticated all-spaces read is a 401 that says nothing about spaces', async () => {
  process.env.ARRA_API_KEY = 'the-rest-key';
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token,blue-river=blue-token';
  for (const route of ['/api/v1/list', '/api/v1/search?q=x']) {
    const { status, text } = await askFull(route, EVERYTHING);
    expect(status).toBe(401);
    expect(text).not.toContain('space');
  }
});
