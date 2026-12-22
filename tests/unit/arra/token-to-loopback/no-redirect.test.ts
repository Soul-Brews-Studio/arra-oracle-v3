// A server that answers "ask over there": bun drops Authorization when the origin changes, but carries on every other header, a space's token among them, and
// the body. So a request with a token is not sent on to another origin, and the command says why. On the same server it is: core answers /api/x with a 308 to /api/v1/x.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { joinHub } from '@/arra/hub-client.ts';
import { tokenFetch } from '@/arra/loopback-base.ts';
import { createApiVersionedFetch } from '@/middleware/api-version.ts';
import { proxyToolCall } from '@/mcp/http-proxy.ts';
import { threeServers } from './kit.ts';
import { SENDERS } from './senders.ts';

let on: ReturnType<typeof threeServers>;
beforeEach(() => { on = threeServers(); on.redirecting(); });
afterEach(() => on.stop());

for (const [who, send] of Object.entries(SENDERS)) {
  test(`${who}: asks nobody else`, async () => {
    await send(on.base).catch(() => {});
    expect([on.seen.arra.length, on.seen.elsewhere]).toEqual([1, []]);
  });
}

test('the token of a space stays as well, and the answer says what happened', async () => {
  on.env({ ORACLE_MCP_HTTP_TOKEN: undefined, ORACLE_TENANT_TOKENS: 'acme=made-up-space-token' });
  const answer = await proxyToolCall(on.base, 'oracle_stats', { tenantId: 'acme' });
  expect(on.seen.arra.map(({ headers }) => headers['x-oracle-tenant-token'])).toEqual(['made-up-space-token']);
  expect(on.seen.elsewhere).toEqual([]);
  expect([answer?.isError, answer?.content[0]?.text]).toEqual([true, expect.stringContaining('redirect')]);
});

test('nor does the code of an invite, which is in the body', async () => {
  await expect(joinHub({ url: on.base, code: 'made-up-code' })).rejects.toThrow('redirect');
  expect([on.seen.arra.length, on.seen.elsewhere]).toEqual([1, []]);
});

test('on the same server a redirect is followed, with the method, the body and the token', async () => {
  const got: string[] = [];
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: createApiVersionedFetch(async (req) => {
    const { pathname } = new URL(req.url);
    got.push([req.method, pathname, req.headers.get('authorization'), await req.text()].join(' '));
    if (pathname === '/api/round') return new Response(null, { status: 307, headers: { location: '/api/v1/round' } });
    return pathname === '/api/seen' ? new Response(null, { status: 302, headers: { location: '/api/v1/other' } }) : Response.json({ ok: true });
  }) });
  try {
    const base = `http://127.0.0.1:${server.port}`, headers = { authorization: 'Bearer made-up' };
    expect((await tokenFetch(`${base}/api/ask`, { method: 'POST', headers, body: 'why' })).status).toBe(200);
    expect((await tokenFetch(`${base}/api/seen`, { headers })).status).toBe(200);
    expect(got.splice(0)).toEqual(['POST /api/ask Bearer made-up why', 'GET /api/seen Bearer made-up ', 'GET /api/other Bearer made-up ']);
    await expect(tokenFetch(`${base}/api/seen`, { method: 'POST', headers, body: 'x' })).rejects.toThrow('redirect (302)'); // a write does not become a read
    await expect(tokenFetch(`${base}/api/round`, { headers })).rejects.toThrow('redirect (307)'); // nor does it go round for ever
    expect(got.length).toBeLessThan(7);
  } finally { server.stop(true); }
});
