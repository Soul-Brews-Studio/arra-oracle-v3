// No credential configured: the person at this machine is the owner, and a Studio whose exact origin is on the CORS list may save the menu, the
// tiers and the types (`listedOrigins`, src/server/store-admin.ts), but only from this machine: a loopback peer, a loopback Host and no relay.
import { expect, test } from 'bun:test';
import { HOSTED, OWN_PAGE, WRITES, from, login, serverWide, type Headers_ } from './kit.ts';

const { send, state, fetched } = await serverWide();
const saves = async (headers: Headers_) => { for (const [method, path, body] of WRITES) expect([method, path, [401, 403].includes((await send(method, path, headers, body)).status)]).toEqual([method, path, false]); };
const refused = async (headers: Headers_) => {
  const before = state();
  for (const [method, path, body] of WRITES) expect([method, path, [401, 403].includes((await send(method, path, headers, body)).status)]).toEqual([method, path, true]);
  expect(state()).toBe(before);
};

for (const origin of ['https://zz.example.test', 'https://studio.buildwithoracle.com:8443', 'http://studio.buildwithoracle.com', 'https://studio.buildwithoracle.com.zz.test', 'https://zz.studio.buildwithoracle.com', 'https://zzstudio.buildwithoracle.com', 'http://localhost:3001', 'https://localhost:3000', 'null']) {
  test(`from this machine, a page of ${origin}: refused, and no address is fetched`, async () => {
    await refused(from(origin));
    await refused({ origin }); // a browser that sends no Sec-Fetch-Site
    expect(fetched()).toBe(0);
  });
}
const ELSEWHERE: Array<[string, Headers_]> = [
  ['a peer that is not loopback', { 'x-arra-peer-ip': '192.168.1.9' }], ['a tailnet login', login('ann@acme.test')], ['a relay', { 'x-forwarded-for': '100.64.0.9' }], ['a relay that names its host', { 'x-forwarded-host': 'box.zz.ts.net' }],
  ['tailscale without a login', { 'tailscale-headers-info': 'https://tailscale.com/s/serve-headers' }], ['a tunnel', { 'cf-connecting-ip': '203.0.113.9' }], ['another Host', { host: 'box.zz.test:4000' }],
  ['a peer the server does not know', { 'x-arra-peer-ip': '' }], ['any Cloudflare header', { 'cf-visitor': 'zz' }], ['a proxy that names the caller', { 'x-real-ip': '192.168.1.9' }], ['a proxy that names itself', { via: '1.1 zz' }],
];
for (const [who, headers] of ELSEWHERE) {
  test(`from another machine (${who}): refused with a listed origin and with none`, async () => {
    await refused(headers);
    await refused({ ...headers, ...from(HOSTED) });
    await refused({ ...headers, origin: HOSTED });
  });
}
test('from this machine: no browser, the own Studio, the hosted one and the Vite port save', async () => {
  await saves({});
  expect(fetched()).toBeGreaterThan(0); // menu/source of the owner
  await saves(OWN_PAGE);
  await saves(from(HOSTED));
  await saves(from('http://localhost:3000'));
  expect((await send('POST', 'menu/layout', from(HOSTED), { layout: 'header' })).headers.get('access-control-allow-origin')).toBe(HOSTED);
  expect((await send('GET', 'menu/layout')).text).toContain('"header"');
});
test('the option is for these routes only: settings refuse the hosted Studio here too', async () => {
  expect((await send('POST', 'settings', from(HOSTED), { locale: 'th' })).status).toBe(403);
  expect((await send('POST', 'settings', {}, { locale: 'th' })).status).toBe(200);
});
test('a note put into a tier that paired oracles read goes with the tiers: the hosted Studio and the Vite port may, another page may not', async () => {
  expect((await send('PATCH', 'tiers/retro', {}, { shared: true })).status).toBe(200);
  for (const [origin, status] of [['https://zz.example.test', 403], [HOSTED, 200], ['http://localhost:3000', 200]] as const) {
    expect([origin, (await send('PUT', 'learn/zz-note', from(origin), { tier: 'retro' })).status]).toEqual([origin, status]);
    expect((await send('PUT', 'learn/zz-note', {}, { tier: 'principle' })).status).toBe(200);
  }
});
