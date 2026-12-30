// With per-tenant tokens (ORACLE_TENANT_TOKENS) an all-spaces read (#3299) is allowed only to a caller who could read
// every tenant anyway: the master token, or a tenant token every tenant accepts. Anyone else gets a 403 that says why;
// tenants are never dropped from the answer in silence.
import { afterEach, expect, test } from 'bun:test';
import { ask, EVERYTHING } from '@tests/_support/all-spaces-kit.ts';

const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, master: process.env.ORACLE_MCP_HTTP_TOKEN };
afterEach(() => {
  for (const [key, value] of [['ORACLE_TENANT_TOKENS', saved.tokens], ['ORACLE_MCP_HTTP_TOKEN', saved.master]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test('an open server (no tenant tokens) answers every space', async () => {
  delete process.env.ORACLE_TENANT_TOKENS;
  expect((await ask('/api/list', EVERYTHING)).status).toBe(200);
});

test('per-tenant tokens: no token, or one tenant\'s token, is a 403 that says why', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token,blue-river=blue-token';
  for (const headers of [EVERYTHING, { ...EVERYTHING, 'X-Oracle-Tenant-Token': 'cedar-token' }]) {
    const { status, body } = await ask('/api/list', headers);
    expect(status).toBe(403);
    expect(body.error).toContain('need a tenant token this request did not carry');
  }
  expect((await ask('/api/search?q=x', EVERYTHING)).status).toBe(403);
});

test('the master token reads every space', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token,blue-river=blue-token';
  process.env.ORACLE_MCP_HTTP_TOKEN = 'the-master';
  expect((await ask('/api/list', { ...EVERYTHING, authorization: 'Bearer the-master' })).status).toBe(200);
  expect((await ask('/api/list', { ...EVERYTHING, authorization: 'Bearer not-the-master' })).status).toBe(403);
});

test('a token every tenant accepts (the * entry) reads every space', async () => {
  process.env.ORACLE_TENANT_TOKENS = '*=shared-token';
  expect((await ask('/api/list', { ...EVERYTHING, 'X-Oracle-Tenant-Token': 'shared-token' })).status).toBe(200);
  expect((await ask('/api/list', { ...EVERYTHING, 'X-Oracle-Tenant-Token': 'wrong' })).status).toBe(403);
});
