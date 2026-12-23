// GET /api/arra/discover makes the server ask other machines. Who starts it, by every way to write the address, counted at a server of this test: that one
// is all it can ask. Started servers with the network object of a real one (NODE_ENV is not `test`); a stand-in for the `tailscale` program names nobody.
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import { join } from 'node:path';
import { admin, appHere, master, OPEN_LOCAL, root, SETTINGS } from '@tests/_support/file-owner-kit.ts';
import { startServer, type StartedServer } from '@tests/_support/started-server.ts';

const heard: string[] = [];
const hub = Bun.serve({ port: 0, fetch: (request) => { heard.push(request.url.slice(request.url.indexOf('/', 7))); return Response.json({ hub: 'zz', nodes: 1 }); } });
const elsewhere = Bun.serve({ port: 0, fetch: () => Response.redirect(`http://127.0.0.1:${hub.port}/moved`, 302) });
const servers = {} as Record<'credentials' | 'none', StartedServer>;

beforeAll(async () => {
  await appHere(); // the database file is there before a server opens it
  const bin = join(root, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(join(bin, 'tailscale'), '#!/bin/sh\necho "{}"\n', { mode: 0o755 });
  const env = { ...SETTINGS, ORACLE_DB_PATH: undefined, NODE_ENV: '', PATH: `${bin}:${process.env.PATH}` };
  servers.credentials = await startServer({ env, timeoutMs: 45_000 });
  servers.none = await startServer({ env: { ...env, ...OPEN_LOCAL }, timeoutMs: 45_000 });
}, 100_000);
afterAll(async () => { for (const server of Object.values(servers)) await server.stop(); for (const own of [hub, elsewhere]) own.stop(true); });
beforeEach(() => { heard.length = 0; });

const HUB = '/api/v1/federation/hub';
type Callers = Record<string, Record<string, string>>;
const go = (server: keyof typeof servers, path: string, headers: Record<string, string>, method = 'GET', query = `hosts=127.0.0.1&port=${hub.port}`) => fetch(`${servers[server].baseUrl}${path}?${query}`, { method, headers, redirect: 'manual' });
const SERVED = ['/api/v1/arra/discover', '/api/v1/arra/discover/'];
const SPELLED = [...SERVED, '/api/arra/discover', '/api/arra/discover/', '/api/v1/ARRA/discover', '/api/v1/arra/Discover', '/API/V1/arra/discover', '/api/v1/arra//discover', '/api/v1/arra/discover//', '/api/v1/arra/%64iscover', '/api/v1/arra/discover%2F', '/api/v1/arra/discover/x'];

const { 'x-requested-with': _mark, 'sec-fetch-site': _site, ...login } = admin as Record<string, string>;
const picture = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'image' }, link = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' };
const ANOTHER_SITE: Callers = { 'a picture on another site': picture, 'a link on another site': link, 'a script on another site': { 'sec-fetch-site': 'cross-site', origin: 'https://zz.example.test' }, 'a frame without a name': { 'sec-fetch-site': 'cross-site', origin: 'null' } };
const OTHER_PROGRAMS: Callers = { 'a page of another program here': { 'sec-fetch-site': 'same-site', origin: 'http://localhost:3000' }, 'a picture on that page': { 'sec-fetch-site': 'same-site' }, 'a page at 127.0.0.1': { 'sec-fetch-site': 'cross-site', origin: 'http://127.0.0.1:3000' } };
const LOGINS: Callers = {
  "the admin's login, a plain request": login, "the admin's login, a link in another program": { ...login, 'sec-fetch-site': 'none' }, "the admin's login, a picture in a note": { ...login, 'sec-fetch-site': 'same-origin' },
  "the admin's login, a link on another site": { ...login, ...link }, 'a login that is no admin': { ...admin, 'tailscale-user-login': 'ann@acme.test' },
};
/** On this machine and no page of another program: with a credential on the server they need the token as well, without any they are the person at it. */
const HERE: Callers = { 'a program on this machine': {}, 'an address typed into the browser': { 'sec-fetch-site': 'none' }, "this server's own page": { 'sec-fetch-site': 'same-origin' } };

for (const [who, headers] of Object.entries({ ...ANOTHER_SITE, ...OTHER_PROGRAMS, ...LOGINS, ...HERE })) test(`credentials set, ${who}: nothing is asked, however the address is written`, async () => {
  const refused = who in HERE ? 401 : 403;
  for (const path of SPELLED) for (const method of ['GET', 'HEAD']) {
    const { status } = await go('credentials', path, headers, method);
    expect([method, path, status, heard.length]).toEqual([method, path, SERVED.includes(path) ? refused : expect.any(Number), 0]);
  }
  const door = await fetch(`${servers.credentials.baseUrl}/api/v1/arra/hub/`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'discover', hosts: '127.0.0.1', port: hub.port }) });
  expect([door.status, heard.length]).toEqual([refused, 0]);
});

for (const [who, headers] of Object.entries({ ...ANOTHER_SITE, 'a login where no admin is set': admin, 'a rebound name': { host: 'zz.example.test' } })) test(`no credential set, ${who}: nothing is asked`, async () => {
  for (const path of SPELLED) for (const method of ['GET', 'HEAD']) {
    const { status } = await go('none', path, headers, method);
    expect([method, path, status, heard.length]).toEqual([method, path, SERVED.includes(path) ? 403 : expect.any(Number), 0]);
  }
});

for (const [server, callers] of [['credentials', { 'the master token': master, "an admin's login from Studio's page": admin, 'the master token from a page of another program': { ...OTHER_PROGRAMS['a page of another program here'], ...master } }], ['none', { ...HERE, ...OTHER_PROGRAMS }]] as Array<[keyof typeof servers, Callers]>) {
  test(`${server === 'none' ? 'no credential' : 'credentials'} set: the owner asks around, with and without the slash`, async () => {
    for (const [who, headers] of Object.entries(callers)) for (const path of SERVED) {
      heard.length = 0;
      const res = await go(server, path, headers);
      expect([who, path, res.status, await res.json()]).toEqual([who, path, 200, expect.objectContaining({ probed: 1, hubs: [expect.objectContaining({ hub: 'zz' })] })]);
      expect(heard).toEqual([HUB]);
    }
  });
}

test('`hosts` and `port` name a machine and a port, nothing else: one bad name and no machine is asked, also by the owner and over the hub door', async () => {
  const own = `127.0.0.1:${hub.port}`;
  for (const bad of [`${own}/off/path?x=1#`, `${own}/`, `${own}?x=1`, `${own}#`, `zz:zz@${own}`, '127.0.0.1:0', '127.0.0.1:65536', '127.0.0.1:']) {
    for (const hosts of [bad, `${own},${bad}`]) {
      const query = await go('credentials', SERVED[0]!, master, 'GET', new URLSearchParams({ hosts }).toString());
      const door = await fetch(`${servers.credentials.baseUrl}/api/v1/arra/hub`, { method: 'POST', headers: { ...master, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'discover', hosts: hosts.split(',') }) });
      expect([hosts, query.status, door.status, heard]).toEqual([hosts, 400, 400, []]);
    }
  }
  for (const port of ['0', '65536', '-1', '1.5', `${hub.port}/off?`, 'zz']) expect([port, (await go('credentials', SERVED[0]!, master, 'GET', new URLSearchParams({ hosts: '127.0.0.1', port }).toString())).status, heard]).toEqual([port, 400, []]);
  expect((await go('credentials', SERVED[0]!, master, 'GET', `hosts=${own}`)).status).toBe(200);
  expect(heard).toEqual([HUB]);
});

test('a machine that answers with a redirect is no hub, and nothing is sent on', async () => {
  const res = await go('credentials', SERVED[0]!, master, 'GET', `hosts=127.0.0.1&port=${elsewhere.port}`);
  expect([res.status, await res.json(), heard]).toEqual([200, expect.objectContaining({ probed: 1, hubs: [] }), []]);
});
