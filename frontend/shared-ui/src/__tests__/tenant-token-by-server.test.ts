/** The space token belongs to the server it was entered for: another server never gets it, also after the person said yes to that server. */
import { expect, test } from 'bun:test';
import { PAGE, pageAt, stored } from './host-env';

const OTHER = 'https://oracle.example';
for (const [k, v] of Object.entries({ 'arra-server-keys': 'done', 'arra-server': OTHER, [`arra-tenant-token@${PAGE}`]: 'home-token', [`arra-tenant@${PAGE}`]: 'cedar', [`arra-space@${PAGE}`]: 'hub:cedar' })) stored.set(k, v);
pageAt(`${PAGE}/`);
let sent: Headers;
(window as { fetch: unknown }).fetch = async (input: RequestInfo | URL, init?: RequestInit) => { sent = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)); return Response.json({}); };
const space = await import('../space');
const { apiUrl } = await import('../host');
const ask = async (input: RequestInfo | URL, init?: RequestInit) => {
  await window.fetch(input, init);
  return [sent.get('X-Oracle-Tenant'), sent.get('X-Oracle-Tenant-Token')];
};

test('nothing kept for the home server goes to the other one, however the request is written', async () => {
  expect(apiUrl('/api/list')).toBe(`${OTHER}/api/list`);
  expect(await ask(apiUrl('/api/list'))).toEqual([null, null]);
  expect(await ask(new Request(apiUrl('/api/list'), { method: 'POST', body: '{}' }))).toEqual([null, null]);
  expect(await ask(apiUrl('/api/list'), { headers: { 'X-Oracle-Tenant': 'willow' } })).toEqual(['willow', null]);
  expect([space.getTenantToken(), space.getTenant(), space.getSpace()]).toEqual(['', '', 'all']);
});

test('the home server still gets its own', async () => {
  expect(await ask('/api/list')).toEqual(['cedar', 'home-token']);
  expect(await ask(`${PAGE}/api/list`)).toEqual(['cedar', 'home-token']);
});

test('a token entered while Studio talks to the other server goes there, and only there', async () => {
  space.setTenantToken('other-token');
  space.setTenant('willow');
  expect(await ask(apiUrl('/api/list'))).toEqual(['willow', 'other-token']);
  expect(await ask('/api/list')).toEqual(['cedar', 'home-token']);
  expect(await ask('https://third.example/api/list')).toEqual([null, null]);
  space.setTenantToken('');
  expect(stored.get(`arra-tenant-token@${PAGE}`)).toBe('home-token');
});
