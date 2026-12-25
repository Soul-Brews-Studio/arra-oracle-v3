// X-Oracle-Tenant: * never lists a private space's notes, grouped or not (#3374).
import { afterEach, expect, test } from 'bun:test';
import { ask, EVERYTHING, setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('list under * has no relic row; the counts are the three open spaces', async () => {
  undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: 'the-master' });
  for (const group of ['true', 'false']) {
    const { status, body } = await ask(`/api/list?limit=100&group=${group}`, { ...EVERYTHING, authorization: 'Bearer the-master' });
    expect(status).toBe(200);
    expect(body.results.some((row: { tenant: string }) => row.tenant === 'relic')).toBe(false);
    expect(body.total).toBe(18);
  }
});
