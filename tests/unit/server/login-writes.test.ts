// A login of ARRA_ADMIN_LOGINS writes from Studio's own page only (src/server/login-writes.ts); the master token needs no page and no mark.
import { expect, test } from 'bun:test';
import { loginWriteRefusal } from '@/server/login-writes.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';

const HOST = 'box.tail1234.ts.net', MARK = { 'x-requested-with': 'arra-studio' };
const ENV = { ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_MCP_HTTP_TOKEN: 'made-up-master' };
const req = (headers: Record<string, string>, method = 'POST') => new Request(`http://${HOST}/api/settings/tools`, { method, headers: { host: HOST, 'x-arra-peer-ip': '127.0.0.1', 'tailscale-user-login': 'boss@acme.test', ...headers } });

test('the page and the mark together: every form a browser gives them in', () => {
  for (const page of [{ 'sec-fetch-site': 'same-origin' }, { origin: `https://${HOST}` }, { referer: `https://${HOST}/settings` }] as Record<string, string>[]) {
    expect([page, storeAdminDenied(req({ ...page, ...MARK }), ENV)]).toEqual([page, null]);
    expect([page, storeAdminDenied(req(page), ENV)?.status]).toEqual([page, 403]);
  }
});
test('no page, an address typed in, another site: refused, and the sentence says what to do', () => {
  for (const headers of [{}, MARK, { ...MARK, 'sec-fetch-site': 'none' }, { ...MARK, 'sec-fetch-site': 'cross-site' }, { ...MARK, referer: 'https://zz.example.test/' }, { 'x-requested-with': 'XMLHttpRequest', 'sec-fetch-site': 'same-origin' }] as Record<string, string>[]) {
    expect([headers, storeAdminDenied(req(headers), ENV) !== null]).toEqual([headers, true]);
  }
  expect(storeAdminDenied(req({}), ENV)?.error).toContain('the command line and a script send the master token');
});
test('a read by the login alone stays, and the master token writes with nothing else', () => {
  expect(storeAdminDenied(req({}, 'GET'), ENV)).toBeNull();
  expect(storeAdminDenied(req({ authorization: 'Bearer made-up-master' }), ENV)).toBeNull();
  expect(loginWriteRefusal(req({}, 'GET'))).not.toContain('saves only');
});
