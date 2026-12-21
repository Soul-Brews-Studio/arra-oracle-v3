// #3313: with per-tenant tokens set, GET /api/search with NO tenant header must not return a token-protected tenant's
// notes. A read with no tenant header reads the default tenant only, in every search mode.
import { afterEach, expect, test } from 'bun:test';
import { ask, COUNTS, TERM } from '@tests/_support/all-spaces-kit.ts';

const saved = process.env.ORACLE_TENANT_TOKENS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });

test('no tenant header: GET /api/search finds the default tenant\'s notes only', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token,blue-river=blue-token';
  for (const mode of ['fts', 'hybrid']) {
    const { status, body } = await ask(`/api/search?q=${TERM}&mode=${mode}&limit=100`);
    expect(status).toBe(200);
    expect(body.results.length).toBeGreaterThan(0);
    expect(body.results.every((hit: { id: string }) => hit.id.startsWith('self-'))).toBe(true);
    expect(body.total).toBeLessThanOrEqual(COUNTS.default);
  }
});
