// An ARRA_ADMIN_LOGINS login through tailscale serve, through the mounted server (#3388): /api/connect/me says storeAdmin on the Host the
// relay forwards (the tailnet name with its port) when the page is the box's own Studio, and false for the same login on a page from
// another origin, where a login is nobody: `isAdmin` is false too.
import { expect, test } from 'bun:test';
import { HOSTED, TAILNET, mount } from './mounted.ts';

const { me, write } = await mount({ ARRA_ADMIN_LOGINS: 'boss@acme.test' });
const BOSS = { 'tailscale-user-login': 'boss@acme.test', 'x-requested-with': 'arra-studio' };

test('same-origin Studio on the tailnet Host: storeAdmin, and the write passes the gate', async () => {
  const page = { ...BOSS, origin: `https://${TAILNET}`, 'sec-fetch-site': 'same-origin' };
  const answer = await me(TAILNET, page);
  expect([answer.isAdmin, answer.storeAdmin]).toEqual([true, true]);
  expect([401, 403]).not.toContain((await write(TAILNET, page)).status);
});

test('same-origin on the tailnet Host with no Sec-Fetch-Site: the Origin is this Host, so storeAdmin', async () => {
  expect((await me(TAILNET, { ...BOSS, origin: `https://${TAILNET}` })).storeAdmin).toBe(true);
});

test('the same admin login on a page from another origin: no admin, no storeAdmin, and the write is 403', async () => {
  const page = { ...BOSS, origin: HOSTED, 'sec-fetch-site': 'cross-site' };
  const answer = await me(TAILNET, page);
  expect([answer.isAdmin, answer.storeAdmin]).toEqual([false, false]);
  expect(JSON.stringify(answer)).not.toContain('boss@acme.test');
  expect((await write(TAILNET, page)).status).toBe(403);
});

test('a login that is not an admin, and no login, are not storeAdmin on the tailnet Host', async () => {
  const same = { origin: `https://${TAILNET}`, 'sec-fetch-site': 'same-origin' };
  expect((await me(TAILNET, { ...same, 'tailscale-user-login': 'eve@acme.test' })).storeAdmin).toBe(false);
  expect((await me(TAILNET, same)).storeAdmin).toBe(false);
});
