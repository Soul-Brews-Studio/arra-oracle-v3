// A space that holds only traces is still a space: with ORACLE_TENANT_TOKENS its token is checked before the
// all-spaces trace list or detail answers its rows (#3369). everyTenantId() used to read oracle_documents only.
import { afterEach, expect, test } from 'bun:test';
import { everyTenantId, TOKEN_REFUSAL } from '@/middleware/all-spaces.ts';
import { ask, EVERYTHING } from '@tests/_support/traces-kit.ts';

const saved = process.env.ORACLE_TENANT_TOKENS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });

test('every tenant counts the spaces that hold only traces', () => {
  expect(everyTenantId()).toEqual(expect.arrayContaining(['blue-river', 'cedar']));
});

test('a trace-only space with a token: the * list and detail are 403 without it', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token';
  for (const route of ['/api/traces', '/api/traces/blue-river-root']) {
    const { status, body } = await ask(route, EVERYTHING);
    expect(status).toBe(403);
    expect(body.error).toBe(TOKEN_REFUSAL);
  }
});
