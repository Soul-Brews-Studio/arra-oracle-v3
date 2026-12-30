// With its own token entry a private space opens, and a wrong token is refused (#3374).
import { afterEach, expect, test } from 'bun:test';
import { ask, RELIC, setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('relic token: 200 and the relic note; wrong token or none: 400', async () => {
  undo = setEnv({ ORACLE_TENANT_TOKENS: 'relic=relic-secret' });
  const ok = await ask('/api/list?limit=100', { ...RELIC, 'X-Oracle-Tenant-Token': 'relic-secret' });
  expect(ok.status).toBe(200);
  expect(ok.body.results.map((row: { id: string }) => row.id)).toEqual(['relic-note']);
  expect((await ask('/api/list', { ...RELIC, 'X-Oracle-Tenant-Token': 'nope' })).status).toBe(400);
  expect((await ask('/api/list', RELIC)).status).toBe(400);
});
