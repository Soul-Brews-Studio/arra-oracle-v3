/** The same browser, with the requests themselves: while an address is not confirmed, no request carries a token or a tenant. */
import { expect, test } from 'bun:test';
import { PAGE, pageAt, stored } from './host-env';

const OLD = 'https://oracle.example';
for (const [k, v] of Object.entries({ 'oracle-studio-host': OLD, 'arra-tenant-token': 'kept-token', 'arra-tenant': 'willow' })) stored.set(k, v);
pageAt(`${PAGE}/`);
let sent: Headers;
(window as { fetch: unknown }).fetch = async (_: RequestInfo | URL, init?: RequestInit) => { sent = new Headers(init?.headers); return Response.json({}); };
const space = await import('../space');
const { answerHost, apiUrl, askedHost } = await import('../host');
const ask = async (url: string, method = 'GET') => {
  await window.fetch(url, { method });
  return [sent.get('X-Oracle-Tenant'), sent.get('X-Oracle-Tenant-Token')];
};

test('no request carries them, before the answer and after it, until the person enters a token', async () => {
  expect([askedHost(), apiUrl('/')]).toEqual([OLD, `${PAGE}/`]);
  const all = async () => [await ask(apiUrl('/api/list')), await ask('/api/learn', 'POST'), await ask(`${OLD}/api/list`)];
  expect(await all()).toEqual([[null, null], [null, null], [null, null]]);
  answerHost(false);
  expect(await all()).toEqual([[null, null], [null, null], [null, null]]);
  space.setTenantToken('entered-now');
  expect(await ask(apiUrl('/api/list'))).toEqual([null, 'entered-now']);
});
