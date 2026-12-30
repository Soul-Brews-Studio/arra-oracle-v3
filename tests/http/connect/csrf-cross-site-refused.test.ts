// Identity is ambient (tailscale serve adds it for whoever the browser is), so a web page must not be able to act as the person:
// a cross-site POST is a 403 and mints, revokes and changes nothing.
import { beforeEach, expect, test } from 'bun:test';
import { db, memberTokens } from '@/db/index.ts';
import { asLogin, asMaster, call, connect, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);
const live = () => db.select().from(memberTokens).all().filter((row) => row.revokedAt === null);
const evil = { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' };

test('a cross-site mint is 403: no new token, and the live one is kept', async () => {
  await mintFor('ann@acme.test');
  const before = live().map((row) => row.id);
  const { status, body } = await call(connect(), 'POST', '/api/connect/token', { headers: { ...asLogin('ann@acme.test'), ...evil } });
  expect(status).toBe(403);
  expect(body.error).toContain('another site');
  expect(live().map((row) => row.id)).toEqual(before);
});

test('an Origin that is not this host is refused when the browser sends no Sec-Fetch-Site', async () => {
  const ann = { 'x-arra-peer-ip': '127.0.0.1', 'tailscale-user-login': 'ann@acme.test' };
  const headers = { ...ann, origin: 'https://evil.example' };
  expect((await call(connect(), 'POST', '/api/connect/token', { headers })).status).toBe(403);
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: { ...ann, origin: 'null' } })).status).toBe(403);
  expect(live()).toHaveLength(0);
});

test('every mutating admin route refuses a cross-site request too', async () => {
  const id = (await call(connect(), 'POST', '/api/connect/token', { headers: asLogin('bob@acme.test') })).body.id;
  const admin = { ...asMaster(), ...evil };
  for (const [path, body] of [['/api/connect/invites', {}], [`/api/connect/members/${id}/revoke`, {}], [`/api/connect/members/${id}/scope`, { scope: 'write' }]] as const) {
    expect((await call(connect(), 'POST', path, { headers: admin, body })).status).toBe(403);
  }
  expect(live()).toHaveLength(1);
  expect(live()[0].scope).toBe('read');
});
