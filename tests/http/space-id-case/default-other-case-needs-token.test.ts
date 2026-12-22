// `Default` is the default space (#3388): it asks for the default space's token and reads the default space's notes.
import { afterEach, expect, test } from 'bun:test';
import { ask, COUNTS, restoreTokens, tokens } from '@tests/_support/space-case-kit.ts';

afterEach(restoreTokens);

test('X-Oracle-Tenant: Default without the default token is refused, with it reads the default space', async () => {
  tokens('default=default-token');
  expect((await ask('/api/list', { 'X-Oracle-Tenant': 'Default' })).status).toBe(400);
  const ok = await ask('/api/list?limit=100', { 'X-Oracle-Tenant': 'Default', 'X-Oracle-Tenant-Token': 'default-token' });
  expect(ok.status).toBe(200);
  expect(ok.body.total).toBe(COUNTS.default);
});
