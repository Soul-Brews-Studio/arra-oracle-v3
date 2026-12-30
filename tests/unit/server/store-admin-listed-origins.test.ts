// `listedOrigins` (src/server/store-admin.ts) asked alone, without the rule on other sites' pages in front of it.
import { expect, test } from 'bun:test';
import { storeAdminDenied } from '@/server/store-admin.ts';

const HOSTED = 'https://studio.buildwithoracle.com';
const ask = (headers: Record<string, string>, listedOrigins: boolean, env = {}) =>
  storeAdminDenied(new Request('http://localhost:4000/zz', { method: 'POST', headers: { host: 'localhost:4000', 'x-arra-peer-ip': '127.0.0.1', ...headers } }), env, 'POST', { listedOrigins })?.status ?? 200;

test('open local mode, from this machine: a listed origin passes with the option only, any other never', () => {
  expect([ask({ origin: HOSTED }, true), ask({ origin: HOSTED }, false)]).toEqual([200, 403]);
  for (const origin of ['https://zz.example.test', `${HOSTED}:8443`, `${HOSTED}.zz.test`, 'http://studio.buildwithoracle.com', 'null']) expect([origin, ask({ origin }, true)]).toEqual([origin, 403]);
});
test('from another machine, or with a credential on the server: a listed origin is worth nothing', () => {
  for (const relay of [{ 'x-arra-peer-ip': '192.168.1.9' }, { 'x-forwarded-for': '100.64.0.9' }, { 'tailscale-user-login': 'ann@acme.test' }, { host: 'box.zz.test' }] as Record<string, string>[]) expect([relay, ask({ ...relay, origin: HOSTED }, true) >= 401]).toEqual([relay, true]);
  for (const env of [{ ORACLE_MCP_HTTP_TOKEN: 'made-up' }, { ARRA_API_KEY: 'made-up' }, { ARRA_ADMIN_LOGINS: 'boss@acme.test' }, { ORACLE_TENANT_TOKENS: '{"acme":"made-up"}' }, { ORACLE_PRIVATE_SPACES: 'acme' }]) expect([env, ask({ origin: HOSTED }, true, env)]).toEqual([env, 401]);
});
