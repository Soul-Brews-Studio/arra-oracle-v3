// Every header that holds a credential counts, not only Authorization, and what the owner wrote into NO_PROXY and no_proxy stays.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { askDirectly, tokenFetch } from '@/arra/loopback-base.ts';
import { threeServers } from './kit.ts';

let on: ReturnType<typeof threeServers>;
beforeEach(() => { on = threeServers(); });
afterEach(() => on.stop());

for (const name of ['authorization', 'x-api-key', 'X-API-Key', 'x-oracle-tenant-token']) {
  test(`${name}: not to the proxy, not to another server`, async () => {
    on.env({ HTTP_PROXY: on.proxyUrl });
    expect((await tokenFetch(`${on.base}/api/x`, { headers: { [name]: 'made-up' } })).status).toBe(200);
    on.redirecting();
    await expect(tokenFetch(`${on.base}/api/x`, { headers: { [name]: 'made-up' } })).rejects.toThrow('redirect');
    expect([on.seen.arra.map(({ headers }) => headers[name.toLowerCase()]), on.seen.proxy, on.seen.elsewhere]).toEqual([['made-up', 'made-up'], [], []]);
  });
}

test('the lists keep what is in them; one that is empty or not set takes what the other says, since a full one would hide it', () => {
  for (const [NO_PROXY, no_proxy, upper, lower] of [
    [undefined, undefined, '127.0.0.1', '127.0.0.1'],
    ['', 'corp.example', 'corp.example,127.0.0.1', 'corp.example,127.0.0.1'],
    ['corp.example', undefined, 'corp.example,127.0.0.1', 'corp.example,127.0.0.1'],
    ['a.example', 'b.example', 'a.example,127.0.0.1', 'b.example,127.0.0.1'],
    ['*', undefined, '*', '*'],
    ['127.0.0.1', 'x.example, 127.0.0.1', '127.0.0.1', 'x.example,127.0.0.1'],
  ] as const) {
    on.env({ NO_PROXY, no_proxy });
    askDirectly(on.base);
    expect([NO_PROXY, no_proxy, process.env.NO_PROXY, process.env.no_proxy]).toEqual([NO_PROXY, no_proxy, upper, lower]);
  }
});

test('a host the owner excluded is still asked directly after a request to this machine', async () => {
  on.env({ HTTP_PROXY: on.proxyUrl, NO_PROXY: '', no_proxy: 'localhost' });
  await tokenFetch(on.base, { headers: { authorization: 'Bearer made-up' } });
  await fetch(`http://localhost:${on.port}/plain`);
  expect(on.seen.proxy).toEqual([]);
});
