// The caller of a plugin's own process or proxy chooses a path and a query, never another host.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { upstreamUrl } from '@/plugins/upstream.ts';
import { upstreamKit, type Said } from './kit.ts';

let kit: Awaited<ReturnType<typeof upstreamKit>>;
beforeAll(async () => { kit = await upstreamKit(); });
afterAll(() => kit.close());

const WAYS: Array<[prefix: string, base: string]> = [['/api/plugins/zz-up/server/', ''], ['/api/zz-up/via/', '/base']];
for (const [prefix, base] of WAYS) {
  test(`${prefix}: the plugin gets every request, nobody else`, async () => {
    const evil = kit.stray;
    for (const tail of [`/${evil}/x`, `//${evil}/x`, `\\${evil}/x`, `\\\\${evil}/x`, `%2F${evil}/x`, `%2F%2F${evil}/x`, `%5C%5C${evil}/x`, `@${evil}/x`, `/user@${evil}/x`, `http://${evil}/x`, `http:%2F%2F${evil}/x`, `/${evil}`]) {
      const res = await kit.ask(`${prefix}${tail}?q=1`);
      expect([tail, res.status]).toEqual([tail, 200]);
      const said = await res.json() as Said;
      expect([tail, said.headers.host === evil, said.search, said.path.startsWith(base)]).toEqual([tail, false, '?q=1', true]);
    }
    expect(kit.strayHits).toEqual([]);
  });
}

for (const [prefix] of WAYS) test(`${prefix}: a redirect of the plugin goes back to the caller, nobody follows it here`, async () => {
  for (const [method, status] of [['GET', 302], ['GET', 301], ['POST', 307], ['POST', 308]] as const) {
    const to = `http://${kit.stray}/x`;
    const res = await kit.ask(`${prefix}go?status=${status}&to=${encodeURIComponent(to)}`, { 'content-type': 'application/json' }, method);
    expect([method, res.status, res.headers.get('location')]).toEqual([method, status, to]);
  }
  expect(kit.strayHits).toEqual([]);
});

test('an encoded slash arrives as it was sent', async () => {
  expect((await (await kit.ask('/api/plugins/zz-up/server/a%2Fb/c%20d')).json() as Said).path).toBe('/a%2Fb/c%20d');
});

test('the target keeps the base\'s scheme, host and port, whatever the path is', () => {
  for (const path of ['//evil.test/x', '/\\evil.test/x', '\\\\evil.test', 'http://evil.test/x', '@evil.test', ':1@evil.test/', '//evil.test:99999/', '']) {
    expect([path, upstreamUrl('http://127.0.0.1:4100/base/', path, '?q=1')?.origin]).toEqual([path, 'http://127.0.0.1:4100']);
  }
  expect(upstreamUrl('not a url', '/x', '')).toBeNull();
});
