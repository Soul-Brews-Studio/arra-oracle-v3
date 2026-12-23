// A page another program on this machine serves (http://localhost:3000, :4321, both on the default CORS list): with a credential set it writes nothing
// under /api/arra and starts no look around the tailnet, unless it sends the master token. Without any credential it works as the person at the machine.
import { afterEach, beforeAll, expect, test } from 'bun:test';
import { setEnv } from '@tests/_support/env-undo.ts';
import { appHere, master, OPEN_LOCAL } from '@tests/_support/file-owner-kit.ts';
import { effects, OTHER_WRITES, sowHub, WRITES } from '@tests/_support/arra-writes-kit.ts';

let ask: Awaited<ReturnType<typeof appHere>>;
let undo = () => {};
beforeAll(async () => { ask = await appHere(); });
afterEach(() => { undo(); undo = () => {}; });

const host = 'localhost:47778';
const PAGES = ['http://localhost:3000', 'http://localhost:4321', 'http://127.0.0.1:3000', 'http://127.0.0.1:4321'].flatMap((origin) => [{ host, origin }, { host, origin, 'sec-fetch-site': 'same-site' }]) as Record<string, string>[];
/** What a picture, a link or a frame on another site sends: no Origin. */
const ELSEWHERE = { host, 'sec-fetch-site': 'cross-site' } as Record<string, string>;
/** Every write, the reads of the two POST doors, and the GET that asks around. Under test nobody is asked (src/arra/discover.ts). */
const requests = (): Array<[method: string, path: string, body?: Record<string, unknown>]> => [
  ...[...WRITES(), ...OTHER_WRITES].map(([path, body]) => ['POST', path, body] as ['POST', string, Record<string, unknown>]),
  ['POST', 'arra/hub', { action: 'discover' }], ['POST', 'arra/vault', { action: 'search', q: 'zz' }], ['GET', 'arra/discover'], ['GET', 'arra/discover/'], ['HEAD', 'arra/discover'], ['HEAD', 'arra/discover/'],
];

for (const runs of ['', '1']) {
  test(`with a credential (ARRA_RUNS_TAKE_TOKEN=${runs || 'not set'}): refused, and nothing changes`, async () => {
    undo = setEnv({ ARRA_RUNS_TAKE_TOKEN: runs });
    sowHub();
    const before = effects();
    for (const page of [...PAGES, ELSEWHERE]) for (const headers of [page, { ...page, authorization: 'Bearer made-up-wrong' }]) for (const [method, path, body] of requests()) {
      expect([page, path, body, (await ask(method, path, headers, body)).status]).toEqual([page, path, body, 403]);
    }
    expect(effects()).toEqual(before);
    for (const page of PAGES) {
      sowHub();
      expect([page, (await ask('POST', 'arra/hub/invite', { ...page, ...master }, { for: '1h' })).status]).toEqual([page, 200]);
      expect([page, (await ask('GET', 'arra/discover', { ...page, ...master })).status]).toEqual([page, 200]);
    }
  }, 30_000);

  test(`without any credential (ARRA_RUNS_TAKE_TOKEN=${runs || 'not set'}): the page writes and asks around`, async () => {
    undo = setEnv({ ...OPEN_LOCAL, ARRA_RUNS_TAKE_TOKEN: runs });
    for (const page of PAGES) {
      for (const [path, body, changes] of WRITES()) {
        sowHub();
        const before = effects();
        expect([page, path, (await ask('POST', path, page, body)).status]).toEqual([page, path, 200]);
        if (changes !== 'rows') expect([path, effects()[changes] !== before[changes]]).toEqual([path, true]);
      }
      expect((await ask('GET', 'arra/discover', page)).status).toBe(200);
    }
    sowHub();
    const before = effects();
    for (const [method, path, body] of requests()) expect([method, path, body, (await ask(method, path, ELSEWHERE, body)).status]).toEqual([method, path, body, 403]);
    expect(effects()).toEqual(before);
  }, 30_000);
}

test("this server's own page: it asks around without a token, but gets no write by being that page", async () => {
  sowHub();
  const before = effects();
  for (const page of [{ host, origin: `http://${host}` }, { host, 'sec-fetch-site': 'same-origin' }] as Record<string, string>[]) {
    expect((await ask('GET', 'arra/discover', page)).status).toBe(200);
    expect((await ask('POST', 'arra/hub', page, { action: 'nodes' })).status).toBe(200);
    for (const [path, body] of WRITES()) expect([path, (await ask('POST', path, page, body)).status]).toEqual([path, 401]);
  }
  expect(effects()).toEqual(before);
});

test('a caller that is no page asks around without a token, as `arra discover` does', async () => {
  expect((await ask('GET', 'arra/discover')).status).toBe(200);
  expect((await ask('POST', 'arra/hub', {}, { action: 'discover' })).status).toBe(200);
});
