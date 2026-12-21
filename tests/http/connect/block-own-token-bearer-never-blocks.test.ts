// Revoking your own token by holding it (the invite member's way) is not an admin removal: nothing is blocked.
import { beforeEach, expect, test } from 'bun:test';
import { db, memberBlocks } from '@/db/index.ts';
import { LOOPBACK, asMaster, call, connect, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('an invite member revokes their own token with it and no block is written', async () => {
  const { body: invite } = await call(connect(), 'POST', '/api/connect/invites', { headers: asMaster() });
  const zed = (await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: invite.code, name: 'Zed' } })).body;
  const revoked = await call(connect(), 'POST', `/api/connect/members/${zed.id}/revoke`, { headers: { authorization: `Bearer ${zed.token}` }, body: {} });
  expect(revoked.body).toMatchObject({ revoked: true, blocked: false });
  expect(db.select().from(memberBlocks).all()).toHaveLength(0);
});
