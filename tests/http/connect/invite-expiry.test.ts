// An invite lives 7 days by default (1 to 90 on request); a code past its time is refused and stays unused.
import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db, memberInvites } from '@/db/index.ts';
import { consumeInvite, createInvite } from '@/connect/invites.ts';
import { LOOPBACK, asMaster, call, connect, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);
const DAY = 86_400_000;

test('default life is 7 days; days is capped to 90', async () => {
  const now = Date.now();
  expect(createInvite({ tenantId: 'default', scope: 'read', createdBy: 't' }, now).expiresAt).toBe(now + 7 * DAY);
  expect(createInvite({ tenantId: 'default', scope: 'read', createdBy: 't', days: 500 }, now).expiresAt).toBe(now + 90 * DAY);
  expect(createInvite({ tenantId: 'default', scope: 'read', createdBy: 't', days: 2 }, now).expiresAt).toBe(now + 2 * DAY);
});

test('a code is good until its second and not after', () => {
  const now = Date.now();
  const { code } = createInvite({ tenantId: 'default', scope: 'read', createdBy: 't', days: 1 }, now);
  expect(consumeInvite(code, 'late', db, now + DAY)).toBeNull();
  expect(db.select().from(memberInvites).get()!.usedAt).toBeNull();
  expect(consumeInvite(code, 'in time', db, now + DAY - 1)).not.toBeNull();
});

test('through the route: an expired code is 401 and mints nothing', async () => {
  const made = (await call(connect(), 'POST', '/api/connect/invites', { headers: asMaster(), body: { days: 1 } })).body;
  db.update(memberInvites).set({ expiresAt: Date.now() - 1 }).where(eq(memberInvites.createdBy, 'master-token')).run();
  const res = await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: made.code, name: 'Late' } });
  expect(res.status).toBe(401);
});
