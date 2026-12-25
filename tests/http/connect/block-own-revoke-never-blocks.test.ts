// A person revoking their OWN token is never blocked, even an admin revoking their own: they can press Connect again.
import { beforeEach, expect, test } from 'bun:test';
import { asLogin, call, connect, memberIdOf, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

for (const login of ['ann@acme.test', 'boss@acme.test']) {
  test(`${login} revokes their own token and connects again`, async () => {
    await mintFor(login);
    const revoked = await call(connect(), 'POST', `/api/connect/members/${await memberIdOf(login)}/revoke`, { headers: asLogin(login), body: {} });
    expect(revoked.body).toMatchObject({ revoked: true, blocked: false });
    const again = await call(connect(), 'POST', '/api/connect/token', { headers: asLogin(login), body: {} });
    expect(again.status).toBe(200);
    expect(again.body.token).toStartWith('arra_m_');
  });
}
