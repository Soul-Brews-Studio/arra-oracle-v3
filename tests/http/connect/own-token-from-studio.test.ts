// A login's new token ends the one it had here, and so does revoking it: the AI that uses it stops. So a login does either from Studio's own page only; a
// script, a link or a picture that just carries the login along changes nothing. Who shows the token itself, an invite code or the master token needs no page.
import { beforeEach, expect, test } from 'bun:test';
import { liveMemberOfToken } from '@/connect/store.ts';
import { db, memberTokens } from '@/db/index.ts';
import { asLogin, asMaster, call, connect, LOOPBACK, resetConnectTables } from '@tests/connect/kit.ts';

beforeEach(resetConnectTables);
const plain = (login: string) => ({ ...LOOPBACK, 'tailscale-user-login': login });
const mint = (headers: Record<string, string>, body: unknown = {}) => call(connect(), 'POST', '/api/connect/token', { headers, body });
const revoke = (id: string, headers: Record<string, string>) => call(connect(), 'POST', `/api/connect/members/${id}/revoke`, { headers });
const rows = () => JSON.stringify(db.select().from(memberTokens).all());
const own = async (login: string) => (await mint(asLogin(login))).body as { token: string; id: string };

for (const login of ['boss@acme.test', 'ann@acme.test']) {
  test(`${login}: only a page of this Studio ends the token in use, by a new one or by revoking it`, async () => {
    const { token, id } = await own(login), before = rows();
    for (const [who, headers] of Object.entries({
      'a script': plain(login), 'a link': { ...plain(login), 'sec-fetch-site': 'none' }, 'a picture on our page': { ...plain(login), 'sec-fetch-site': 'same-origin' },
      'a script with the mark': { ...plain(login), 'x-requested-with': 'arra-studio' }, 'a wrong token beside it': { ...plain(login), authorization: 'Bearer made-up-wrong' },
    })) for (const [what, { status, body }] of [['mint', await mint(headers, { name: 'Zz' })], ['revoke', await revoke(id, headers)]] as const) {
      expect([who, what, status, body.error]).toEqual([who, what, 403, expect.stringContaining('Refused: a login opens this only')]);
    }
    expect([rows(), !!liveMemberOfToken(token)]).toEqual([before, true]);
  });

  test(`${login}: from Studio, and with the master token beside the login, both are done`, async () => {
    for (const headers of [asLogin(login), { ...plain(login), ...asMaster() }]) {
      const first = await own(login), second = await mint(headers);
      expect([second.status, liveMemberOfToken(first.token)]).toEqual([200, null]);
      expect([(await revoke(second.body.id, headers)).body, liveMemberOfToken(second.body.token)]).toEqual([{ revoked: true, id: second.body.id, blocked: false }, null]);
    }
  });
}

test('who holds the token revokes it, and an invite code mints, without a page', async () => {
  const { token, id } = await own('ann@acme.test');
  for (const headers of [plain('ann@acme.test'), LOOPBACK]) {
    const { code } = (await call(connect(), 'POST', '/api/connect/invites', { headers: asMaster(), body: {} })).body as { code: string };
    expect((await mint(headers, { invite: code, name: 'Zed' })).status).toBe(200);
  }
  const { token: last, id: lastId } = await own('ann@acme.test');
  expect([liveMemberOfToken(token), id === lastId]).toEqual([null, false]);
  expect([(await revoke(lastId, { ...LOOPBACK, authorization: `Bearer ${last}` })).status, liveMemberOfToken(last)]).toEqual([200, null]);
});
