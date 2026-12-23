// ARRA_API_TOKEN or ARRA_API_KEY beside the master token: every route under /api/arra, a read as well, takes a token first. All of them, read from the router.
import { afterEach, beforeAll, expect, test } from 'bun:test';
import { arraRoutes } from '@/routes/arra/index.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { appHere, admin, master } from '@tests/_support/file-owner-kit.ts';
import { effects, OTHER_WRITES, READS, sowHub, WRITES } from '@tests/_support/arra-writes-kit.ts';

let ask: Awaited<ReturnType<typeof appHere>>;
let undo = () => {};
beforeAll(async () => { ask = await appHere(); });
afterEach(() => { undo(); undo = () => {}; });

const OTHER = 'made-up-other', bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const routes = arraRoutes.routes.map(({ method, path }) => [method, path.replace('/api/', '').replace(/:[^/]+/g, 'zz')] as [string, string]);

for (const layer of ['ARRA_API_TOKEN', 'ARRA_API_KEY']) {
  test(`${layer} beside it: without a token, with a wrong one or with a login alone no route answers`, async () => {
    undo = setEnv({ [layer]: OTHER });
    sowHub();
    const before = effects();
    expect(routes.length).toBeGreaterThan(20);
    const calls: Array<[method: string, path: string, body?: Record<string, unknown>]> = [...READS, ['GET', 'arra/discover?hosts=zz'], ['GET', 'arra/search?q=zz'], ['GET', 'arra/read?id=zz'], ...[...WRITES(), ...OTHER_WRITES].map(([path, body]) => ['POST', path, body] as [string, string, Record<string, unknown>])];
    for (const headers of [{}, bearer('made-up-wrong'), admin] as Record<string, string>[]) {
      for (const [method, path, body] of calls) for (const way of [path, path.replace(/(?=\?|$)/, '/')]) expect([headers, method, way, body, (await ask(method, way, headers, body)).status]).toEqual([headers, method, way, body, 401]);
      for (const [method, path] of routes) expect([method, path, [401, 422].includes((await ask(method, path, headers, method === 'GET' ? undefined : {})).status)]).toEqual([method, path, true]); // 422: the body or the query is judged first, nothing ran
    }
    expect(effects()).toEqual(before);
  }, 30_000);

  test(`${layer} beside it: the reads take either token, a write ${layer === 'ARRA_API_KEY' ? 'too' : 'the master token'}`, async () => {
    undo = setEnv({ [layer]: OTHER });
    for (const [method, path, body] of READS) for (const headers of [master, bearer(OTHER)]) expect([path, body, (await ask(method, path, headers, body)).status]).toEqual([path, body, 200]);
    for (const [path, body] of WRITES()) {
      sowHub();
      const before = effects();
      const own = await ask('POST', path, bearer(OTHER), body); // ARRA_API_KEY is a master token by itself
      expect([path, own.status, layer === 'ARRA_API_KEY' || JSON.stringify(effects()) === JSON.stringify(before)]).toEqual([path, layer === 'ARRA_API_KEY' ? 200 : 403, true]);
      sowHub();
      expect([path, (await ask('POST', path, master, body)).status]).toEqual([path, 200]);
    }
  }, 30_000);
}
