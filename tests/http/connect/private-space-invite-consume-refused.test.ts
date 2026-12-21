// An invite that names a private space cannot be used, and stays unspent (#3374).
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { LOOPBACK, call, connect, resetConnectTables } from '@tests/connect/kit';
import { createInvite } from '@/connect/invites.ts';
import { db, memberInvites, memberTokens } from '@/db/index.ts';
import { setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
beforeEach(resetConnectTables);
afterEach(() => undo());

test('consuming a relic invite is a 403, the invite is not spent, no token is minted', async () => {
  undo = setEnv({ ORACLE_TENANT_TOKENS: 'relic=relic-secret' });
  const invite = createInvite({ tenantId: 'relic', scope: 'read', createdBy: 'test' });
  const res = await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: invite.code, name: 'Zed' } });
  expect(res.status).toBe(403);
  expect(db.select().from(memberInvites).get()!.usedAt).toBeNull();
  expect(db.select().from(memberTokens).all()).toHaveLength(0);
});
