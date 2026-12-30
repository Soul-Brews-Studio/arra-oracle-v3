// A '*' token does not open a private space; only its own entry does (#3374).
import { afterEach, expect, test } from 'bun:test';
import { ask, RELIC, setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('only *=shared set: relic is a 400 even with the shared token, cedar opens with it', async () => {
  undo = setEnv({ ORACLE_TENANT_TOKENS: '*=shared-token' });
  const token = { 'X-Oracle-Tenant-Token': 'shared-token' };
  expect((await ask('/api/list', { ...RELIC, ...token })).status).toBe(400);
  expect((await ask('/api/list', { 'X-Oracle-Tenant': 'cedar', ...token })).status).toBe(200);
});
