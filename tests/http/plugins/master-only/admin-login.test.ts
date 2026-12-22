// The owner in Studio holds no bearer: tailscale serve adds the login, and ARRA_ADMIN_LOGINS names it. That login opens the closed routes that only
// read, for a request one of Studio's own pages sent. What runs or changes something takes the token.
import { afterEach, expect, test } from 'bun:test';
import { ACTS, LISTED, MASTER, READS, SERVER_ALIASES, VECTOR_SERVERS, bearer, masterKit } from './kit.ts';

let kit: Awaited<ReturnType<typeof masterKit>>;
afterEach(() => kit.close());

const HOST = 'box.tailnet-name.ts.net:47778';
const RELAY = { 'x-arra-peer-ip': '127.0.0.1', host: HOST, 'x-forwarded-for': '100.64.0.7', 'x-forwarded-host': HOST };
const login = (who: string, more: Record<string, string> = {}) => ({ ...RELAY, 'tailscale-user-login': who, 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio', ...more });
const OWNER = login('Boss@acme.test');
const ADMIN = { ARRA_ADMIN_LOGINS: 'boss@acme.test' };
const SERVERS: Record<string, Record<string, string>> = { 'an admin login only': ADMIN, 'an admin login and a master token': { ...ADMIN, ORACLE_MCP_HTTP_TOKEN: MASTER } };
const ALL = [...READS, ...ACTS];
const SENTENCE = /^This needs the master token of this server, sent as a Bearer\. A login does not open it/;
const without = (headers: Record<string, string>, ...names: string[]) => Object.fromEntries(Object.entries(headers).filter(([name]) => !names.includes(name)));

async function expectAll(status: number, headers: Record<string, string>, routes: ReadonlyArray<readonly [string, string]> = ALL) {
  for (const [method, path] of routes) expect([method, path, (await kit.ask(method, path, { headers })).status]).toEqual([method, path, status]);
  expect(kit.ran()).toBe(0);
}

for (const [name, env] of Object.entries(SERVERS)) {
  test(`${name}: the login reads, and gets nothing done`, async () => {
    kit = await masterKit(env);
    await expectAll(403, login('ann@acme.test'));
    await expectAll(401, without(OWNER, 'tailscale-user-login'));
    for (const [method, path] of [...ACTS, ...SERVER_ALIASES, ...VECTOR_SERVERS]) {
      const res = await kit.ask(method, path, { headers: OWNER });
      expect([method, path, res.status, (await res.json() as { error: string }).error]).toEqual([method, path, 403, expect.stringMatching(SENTENCE)]);
    }
    expect(kit.ran()).toBe(0);
    for (const [method, path] of READS) expect([method, path, (await kit.ask(method, path, { headers: OWNER })).status]).toEqual([method, path, 200]);
    expect(kit.ran()).toBe(READS.length);
  });
}

test('the login of a server without a master token gets the same no, and is told what to set', async () => {
  kit = await masterKit(ADMIN);
  expect(await (await kit.ask('POST', '/api/watcher/start', { headers: OWNER })).json()).toEqual({ error: expect.stringContaining('None is set here: set ORACLE_MCP_HTTP_TOKEN.') });
});

test('a login that did not come from the trusted proxy does not count', async () => {
  kit = await masterKit(ADMIN);
  await expectAll(401, { ...OWNER, 'x-arra-peer-ip': '100.64.0.9' }); // sent straight to the port
  await expectAll(401, without(OWNER, 'x-arra-peer-ip'));
  await expectAll(401, { ...OWNER, 'cf-ray': 'abc' });
  await expectAll(401, { ...OWNER, host: 'evil.example:47778' }); // a page that made its own name point at this machine
});

test('a page of another site cannot use the login the browser sends by itself, on any method', async () => {
  kit = await masterKit(ADMIN);
  for (const site of ['cross-site', 'same-site']) await expectAll(403, { ...OWNER, 'sec-fetch-site': site, referer: `https://${HOST}/sessions` });
  const plain = without(OWNER, 'sec-fetch-site');
  await expectAll(403, { ...plain, origin: 'https://evil.example' });
  await expectAll(403, { ...plain, origin: 'null' });
});

test('a read by login alone must show that a page of this Studio sent it', async () => {
  kit = await masterKit(ADMIN);
  const plain = without(OWNER, 'sec-fetch-site');
  await expectAll(403, plain, READS); // an <img> or a link over plain http: no Origin, no Sec-Fetch-Site
  await expectAll(403, { ...plain, referer: 'http://evil.example/' }, READS);
  await expectAll(403, { ...OWNER, 'sec-fetch-site': 'none' }, READS); // a link in a mail program
  expect((await kit.ask('GET', '/api/plugins/signal/status', { headers: { ...plain, referer: `http://${HOST}/sessions` } })).status).toBe(200);
});

test('a picture or a link in a note somebody wrote is same-origin too: only the header of Studio\'s own fetch opens a read', async () => {
  kit = await masterKit(ADMIN);
  const inNote = without(OWNER, 'x-requested-with');
  for (const dest of ['image', 'document', 'iframe', 'empty']) await expectAll(403, { ...inNote, 'sec-fetch-dest': dest }, READS);
  await expectAll(403, { ...without(inNote, 'sec-fetch-site'), referer: `http://${HOST}/doc/made-up` }, READS);
  await expectAll(403, { ...inNote, 'x-requested-with': 'XMLHttpRequest' }, READS);
  const older = await kit.ask('GET', '/api/plugins/signal/status', { headers: inNote });
  expect((await older.json() as { error: string }).error).toContain('If this is Studio, reload the page');
  expect((await kit.ask('HEAD', '/api/plugins/signal/status', { headers: inNote })).status).toBe(403);
  expect((await kit.ask('HEAD', '/api/plugins/signal/status', { headers: OWNER })).status).toBe(200);
  expect(kit.ran()).toBe(1);
});

test('the master token needs none of that', async () => {
  kit = await masterKit({ ...ADMIN, ORACLE_MCP_HTTP_TOKEN: MASTER });
  const headers = { ...bearer(MASTER), 'sec-fetch-site': 'cross-site' };
  for (const [method, path] of LISTED) expect([path, (await kit.ask(method, path, { headers })).status]).toEqual([path, 200]);
});

test('no credential configured: closed, also for a login and for a person on this machine', async () => {
  kit = await masterKit();
  await expectAll(401, OWNER);
  await expectAll(401, { 'x-arra-peer-ip': '127.0.0.1', host: 'localhost:47778', 'sec-fetch-site': 'same-origin' });
});

test('ARRA_API_TOKEN set: that gate takes no login, for these routes as for core ones', async () => {
  kit = await masterKit({ ...ADMIN, ARRA_API_TOKEN: MASTER });
  expect((await kit.ask('GET', '/api/stats', { headers: OWNER })).status).toBe(401);
  await expectAll(401, OWNER);
});

test('a private space still wants its own token, from the owner too', async () => {
  kit = await masterKit({ ...ADMIN, ORACLE_PRIVATE_SPACES: 'vault-a', ORACLE_TENANT_TOKENS: 'vault-a=made-up-space-token' });
  const asked = { ...OWNER, 'x-oracle-tenant': 'vault-a' };
  const core = (await kit.askServer('GET', '/api/v1/stats', { headers: asked })).status;
  expect(core).toBeGreaterThanOrEqual(400);
  expect((await kit.askServer('GET', '/api/v1/plugins/signal/status', { headers: OWNER })).status).toBe(200);
  const before = kit.ran();
  expect((await kit.askServer('GET', '/api/v1/plugins/signal/status', { headers: asked })).status).toBe(core);
  expect(kit.ran()).toBe(before);
});

test("a space's own token is not the owner", async () => {
  kit = await masterKit({ ...ADMIN, ORACLE_PRIVATE_SPACES: 'vault-a', ORACLE_TENANT_TOKENS: 'vault-a=made-up-space-token' });
  await expectAll(403, { ...RELAY, 'x-oracle-tenant': 'vault-a', 'x-oracle-tenant-token': 'made-up-space-token' });
});
