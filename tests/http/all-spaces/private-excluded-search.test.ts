// X-Oracle-Tenant: * never searches a private space, even with the master token (#3374).
import { afterEach, expect, test } from 'bun:test';
import { ask, EVERYTHING, setEnv, TERM } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('search under * has no relic hit, with and without the master token', async () => {
  undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: 'the-master', ORACLE_TENANT_TOKENS: undefined });
  for (const headers of [EVERYTHING, { ...EVERYTHING, authorization: 'Bearer the-master' }]) {
    const { status, body } = await ask(`/api/search?q=${TERM}&mode=fts&limit=100`, headers);
    expect(status).toBe(200);
    expect(body.results.some((hit: { id: string }) => hit.id === 'relic-note')).toBe(false);
    expect(body.total).toBe(18);
    expect(body.results.length).toBeGreaterThan(0);
    expect(body.results.some((hit: { tenant?: string }) => hit.tenant === 'cedar')).toBe(true);
  }
});
