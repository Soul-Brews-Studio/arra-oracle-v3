// The other half of the cross-site guard: a "simple" post (a form or text/plain: no CORS preflight) is refused, and the page's own request goes through.
import { beforeEach, expect, test } from 'bun:test';
import { db, memberTokens } from '@/db/index.ts';
import { asLogin, call, connect, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);
const ann = asLogin('ann@acme.test');
const count = () => db.select().from(memberTokens).all().length;

test('text/plain, a form and a missing content type are refused: nothing minted', async () => {
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'text/plain;charset=UTF-8']) {
    expect((await call(connect(), 'POST', '/api/connect/token', { headers: { ...ann, 'content-type': type } })).status).toBe(403);
  }
  const bare = await connect().handle(new Request('http://local/api/connect/token', { method: 'POST', headers: ann }));
  expect(bare.status).toBe(403);
  expect(count()).toBe(0);
});

test('the page\'s own request is allowed: same-origin Sec-Fetch-Site, or an Origin that is this host', async () => {
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: { ...ann, 'sec-fetch-site': 'same-origin', origin: 'http://local' } })).status).toBe(200);
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: { ...ann, origin: 'http://local' } })).status).toBe(200);
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: { ...ann, 'content-type': 'application/json; charset=utf-8' } })).status).toBe(200);
});

test('a read (GET) is not a post: the page reads /me with no content type', async () => {
  expect((await call(connect(), 'GET', '/api/connect/me', { headers: ann })).status).toBe(200);
});
