/**
 * A Tailscale login rides on every request of that browser. It counts as admin only when no page of another site made the
 * request, reads included. The master token is not ambient and is not touched.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { contextOf } from '@/routes/connect/model.ts';
import { isOwnerRequest } from '@/routes/arra/guard.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';

const HOST = 'box.tail1234.ts.net';
const ENV = { ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_MCP_HTTP_TOKEN: 'master-for-test' };
const saved = Object.keys(ENV).map((name) => [name, process.env[name]] as const);
beforeEach(() => { Object.assign(process.env, ENV); });
afterEach(() => { for (const [name, value] of saved) { if (value === undefined) delete process.env[name]; else process.env[name] = value; } });

const ask = (headers: Record<string, string>, credential: Record<string, string>) => {
  const request = new Request(`http://${HOST}/api/vector/export`, { headers: { host: HOST, 'x-arra-peer-ip': '127.0.0.1', 'x-forwarded-for': '100.64.0.9', ...credential, ...headers } });
  const ctx = contextOf(request, { env: ENV });
  return { store: storeAdminDenied(request, ENV)?.status ?? 'yes', owner: isOwnerRequest(request), admin: ctx.ok && ctx.admin };
};
const LOGIN = { 'tailscale-user-login': 'boss@acme.test' };
const YES = { store: 'yes', owner: true, admin: true };

test.each([
  { 'sec-fetch-site': 'cross-site', origin: 'https://studio.buildwithoracle.com' },
  { 'sec-fetch-site': 'same-site', origin: 'https://other.tail1234.ts.net' },
  { origin: 'https://studio.buildwithoracle.com' },
  { origin: 'null' },
])('a read a page of another site asks for is no admin by login: %j', (headers) => {
  expect(ask(headers, LOGIN)).toEqual({ store: 403, owner: false, admin: false });
});

test.each([{ 'sec-fetch-site': 'same-origin' }, { 'sec-fetch-site': 'none' }, { origin: `https://${HOST}` }, {}])('the own page, a typed address and a program still are: %j', (headers) => {
  expect(ask(headers, LOGIN)).toEqual(YES);
});

test('the master token reads from anywhere, as before', () => {
  for (const headers of [{ 'sec-fetch-site': 'cross-site', origin: 'https://studio.buildwithoracle.com' }, {}]) expect(ask(headers, { authorization: 'Bearer master-for-test' })).toEqual(YES);
});
