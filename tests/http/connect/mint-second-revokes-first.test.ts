// One live token per person per space: minting again revokes the previous one (and /mcp stops taking it).
import { beforeEach, expect, test } from 'bun:test';
import { isLiveMemberToken } from '@/connect/store.ts';
import { call, connect, mintFor, asLogin, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('the second token works, the first is revoked, and the list says so', async () => {
  const first = await mintFor('ann@acme.test');
  const second = await mintFor('ann@acme.test');
  expect(second).not.toBe(first);
  expect(isLiveMemberToken(first)).toBe(false);
  expect(isLiveMemberToken(second)).toBe(true);
  const me = await call(connect(), 'GET', '/api/connect/me', { headers: asLogin('ann@acme.test') });
  expect(me.body.tokens.map((t: { revoked: boolean }) => t.revoked)).toEqual([false, true]);
});

test('another person is not touched', async () => {
  const bob = await mintFor('bob@acme.test');
  await mintFor('ann@acme.test');
  await mintFor('ann@acme.test');
  expect(isLiveMemberToken(bob)).toBe(true);
});
