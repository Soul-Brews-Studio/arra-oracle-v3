// A space with its own token keeps it under every case of its id (#3388): `Cedar` is not opened by the `*` token or by none.
import { afterEach, expect, test } from 'bun:test';
import { ask, restoreTokens, tokens } from '@tests/_support/space-case-kit.ts';

afterEach(restoreTokens);

test('with a shared token set, Cedar still asks for cedar\'s own token', async () => {
  tokens('cedar=cedar-token,*=shared-token');
  expect((await ask('/api/list', { 'X-Oracle-Tenant': 'Cedar', 'X-Oracle-Tenant-Token': 'shared-token' })).status).toBe(400);
  expect((await ask('/api/list', { 'X-Oracle-Tenant': 'Cedar', 'X-Oracle-Tenant-Token': 'cedar-token' })).status).toBe(200);
  expect((await ask('/api/list', { 'X-Oracle-Tenant': 'blue-river', 'X-Oracle-Tenant-Token': 'shared-token' })).status).toBe(200); // a space with no entry of its own still opens with the shared one
});

test('with only cedar\'s token set, Cedar without a token is refused', async () => {
  tokens('cedar=cedar-token');
  expect((await ask('/api/list', { 'X-Oracle-Tenant': 'Cedar' })).status).toBe(400);
  expect((await ask('/api/list', { 'X-Oracle-Tenant': 'blue-river' })).status).toBe(200); // no token covers it: open, as before
});
