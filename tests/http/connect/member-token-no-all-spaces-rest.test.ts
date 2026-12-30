// A member token ("Connect my AI") is pinned to its company space: over REST it never reads every space (#3299).
// X-Oracle-Tenant: * with a member token as Bearer is a 403, on an open server too.
import { beforeEach, expect, test } from 'bun:test';
import { ask, EVERYTHING } from '@tests/_support/all-spaces-kit.ts';
import { PINNED_REFUSAL } from '@/middleware/all-spaces.ts';
import { mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(() => resetConnectTables());

test('a member token asking for all spaces is refused with 403, on list and on search', async () => {
  const token = await mintFor('ann@acme.test', { 'x-oracle-tenant': 'cedar' });
  expect(token).toBeTruthy();
  for (const route of ['/api/list', '/api/search?q=everythingterm']) {
    const { status, body } = await ask(route, { ...EVERYTHING, authorization: `Bearer ${token}` });
    expect(status).toBe(403);
    expect(body.error).toBe(PINNED_REFUSAL);
  }
});
