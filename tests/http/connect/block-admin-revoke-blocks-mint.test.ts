// An admin's revoke of another person blocks that login in the space: pressing Connect again is a 403 that says why.
import { beforeEach, expect, test } from 'bun:test';
import { asLogin, asMaster, call, connect, memberIdOf, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

for (const [who, headers] of [['the master token', asMaster()], ['an admin login', asLogin('boss@acme.test')]] as const) {
  test(`${who} revokes Ann; her next mint is refused`, async () => {
    await mintFor('ann@acme.test');
    const revoked = await call(connect(), 'POST', `/api/connect/members/${await memberIdOf('ann@acme.test')}/revoke`, { headers, body: {} });
    expect(revoked.body).toMatchObject({ revoked: true, blocked: true });
    const again = await call(connect(), 'POST', '/api/connect/token', { headers: asLogin('ann@acme.test'), body: {} });
    expect(again.status).toBe(403);
    expect(again.body.error).toBe('An admin removed your access to this space');
    expect(again.body.token).toBeUndefined();
  });
}
