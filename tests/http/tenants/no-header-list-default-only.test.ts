// #3313: with per-tenant tokens set, GET /api/list with NO tenant header read every tenant's rows, so the 403 on
// X-Oracle-Tenant: * (#3312) could be bypassed by leaving the header off. A read with no tenant header reads the
// default tenant only, as stats already did.
import { afterEach, expect, test } from 'bun:test';
import { ask, COUNTS } from '@tests/_support/all-spaces-kit.ts';

const saved = process.env.ORACLE_TENANT_TOKENS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });

test('no tenant header: GET /api/list returns the default tenant\'s notes only', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token,blue-river=blue-token';
  for (const group of ['true', 'false']) {
    const { status, body } = await ask(`/api/list?limit=100&group=${group}`);
    expect(status).toBe(200);
    expect(body.total).toBe(COUNTS.default);
    expect(body.results).toHaveLength(COUNTS.default);
    expect(body.results.every((row: { id: string }) => row.id.startsWith('self-'))).toBe(true);
  }
});
