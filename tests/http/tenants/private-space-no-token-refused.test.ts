// A private space fails closed: with no token configured at all, a request naming it is a 400 (#3374).
import { afterEach, expect, test } from 'bun:test';
import { ask, RELIC, setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('no ORACLE_TENANT_TOKENS: relic is refused, a normal space is open', async () => {
  undo = setEnv({ ORACLE_TENANT_TOKENS: undefined });
  const refused = await ask('/api/list', RELIC);
  expect(refused.status).toBe(400);
  expect(refused.body.error).toContain('private space "relic" has no token configured');
  expect((await ask('/api/list', { 'X-Oracle-Tenant': 'cedar' })).status).toBe(200);
});
