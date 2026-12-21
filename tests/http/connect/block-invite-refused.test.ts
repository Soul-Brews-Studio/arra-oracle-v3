// An invite does not let a blocked login back in: the mint is a 403 and the invite stays unspent for the person it was meant for.
import { beforeEach, expect, test } from 'bun:test';
import { db, memberInvites } from '@/db/index.ts';
import { asLogin, asMaster, call, connect, memberIdOf, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('blocked Ann uses an invite: refused, and the invite is still unused', async () => {
  await mintFor('ann@acme.test');
  await call(connect(), 'POST', `/api/connect/members/${await memberIdOf('ann@acme.test')}/revoke`, { headers: asMaster(), body: {} });
  const { body: invite } = await call(connect(), 'POST', '/api/connect/invites', { headers: asMaster() });
  const used = await call(connect(), 'POST', '/api/connect/token', { headers: asLogin('ann@acme.test'), body: { invite: invite.code } });
  expect(used.status).toBe(403);
  expect(used.body.error).toBe('An admin removed your access to this space');
  expect(db.select().from(memberInvites).get()!.usedAt).toBeNull();
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: asLogin('bob@acme.test'), body: { invite: invite.code } })).status).toBe(200);
});
