// A member token records its last use, at most once a minute.
import { beforeEach, expect, test } from 'bun:test';
import { db, memberTokens } from '@/db/index.ts';
import { TOUCH_EVERY_MS, memberForToken } from '@/connect/store.ts';
import { mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);
const lastUsed = () => db.select().from(memberTokens).get()!.lastUsedAt;

test('first use sets it; a use inside the minute leaves it; a use after the minute moves it', async () => {
  const token = await mintFor('ann@acme.test');
  expect(lastUsed()).toBeNull();
  const t0 = Date.now();
  memberForToken(token, t0);
  expect(lastUsed()).toBe(t0);
  memberForToken(token, t0 + TOUCH_EVERY_MS - 1);
  expect(lastUsed()).toBe(t0);
  memberForToken(token, t0 + TOUCH_EVERY_MS);
  expect(lastUsed()).toBe(t0 + TOUCH_EVERY_MS);
});

test('a revoked token is never touched', async () => {
  const token = await mintFor('ann@acme.test');
  db.update(memberTokens).set({ revokedAt: 1 }).run();
  expect(memberForToken(token)).toBeNull();
  expect(lastUsed()).toBeNull();
});
