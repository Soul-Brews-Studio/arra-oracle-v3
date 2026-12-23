// The menu, the tiers and the content types are one for every space: on a server with credentials only the owner changes them.
import { expect, test } from 'bun:test';
import { mintFor } from '@tests/connect/kit.ts';
import { HOSTED, MASTER, OWN_PAGE, WRITES, bearer, from, login, serverWide, type Headers_ } from './kit.ts';

const { send, state, fetched } = await serverWide({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_TENANT_TOKENS: '{"acme":"made-up-acme"}' });
const member = await mintFor('ann@acme.test');
const admin = login('boss@acme.test');

const REFUSED: Array<[who: string, headers: Headers_, status: number]> = [
  ['nobody', {}, 401], ['nobody, from a page of this server', OWN_PAGE, 401], ['nobody, from the hosted Studio', from(HOSTED), 401], ['a wrong token', bearer('made-up-wrong'), 403],
  ['a login that is no admin', { ...login('ann@acme.test'), ...OWN_PAGE }, 403], ["an admin's login from another site's page", { ...admin, ...from('https://zz.example.test') }, 403],
  ["an admin's login alone, no page", admin, 403], ["an admin's login from a page of this server, not sent by Studio's code", { ...admin, 'sec-fetch-site': 'same-origin' }, 403], ["an admin's login with Studio's mark and no page", { ...admin, 'x-requested-with': 'arra-studio' }, 403],
  ["another site's page without a login", from('https://zz.example.test'), 403], ["an admin's login from the hosted Studio", { ...admin, ...from(HOSTED) }, 403],
  ['a named space without its token', { 'x-oracle-tenant': 'acme' }, 400], ['a named space with its token', { 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 'made-up-acme' }, 403], ['a member token', bearer(member), 403],
];
for (const [who, headers, status] of REFUSED) {
  test(`${who}: every one of them is ${status}, and nothing came of it`, async () => {
    const before = state();
    for (const [method, path, body] of WRITES) {
      const got = await send(method, path, headers, body);
      expect([method, path, got.status]).toEqual([method, path, status]);
      expect(JSON.parse(got.text).error).toBeString(); // the sentence Studio shows
    }
    expect(state()).toBe(before);
    expect(fetched()).toBe(0);
  });
}

test('the reads and the dry run stay open', async () => {
  for (const path of ['menu', 'menu/nav', 'menu/layout', 'menu/source', 'tiers', 'content-types']) expect([path, (await send('GET', path)).status]).toEqual([path, 200]);
  expect(JSON.parse((await send('POST', 'tiers/resolve')).text).applied).toBe(false);
});

for (const [who, headers] of [['the master token', bearer(MASTER)], ['the master token with an Origin', { ...bearer(MASTER), ...from('https://zz.example.test') }], ["the admin's login from this server's own Studio", { ...admin, ...OWN_PAGE }]] as Array<[string, Headers_]>) {
  test(`${who}: they are carried out`, async () => {
    for (const [method, path, body] of WRITES) expect([method, path, [401, 403].includes((await send(method, path, headers, body)).status)]).toEqual([method, path, false]);
    const nav = { sections: [{ key: 'own', label: who.slice(0, 30), tabs: [{ label: 'ZZ', path: '/zz' }] }] };
    expect((await send('POST', 'menu/nav', headers, nav)).status).toBe(200);
    expect((await send('GET', 'menu/nav')).text).toContain(who.slice(0, 30));
    expect((await send('PATCH', 'tiers/retro', headers, { label: who.slice(0, 20) })).status).toBe(200);
    expect((await send('GET', 'tiers')).text).toContain(who.slice(0, 20));
  });
}
