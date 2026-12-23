// What a person reads in Studio when a route is for the owner only: the server's own sentence. A plugin page asks through the host
// Studio gives it (frontend/src/plugins/host.ts, fetchJson), which throws the answer's `error`; Sessions and Skills print that same field.
import { afterEach, expect, test } from 'bun:test';
import { createHost } from '../../../../frontend/src/plugins/host.ts';
import { MASTER, masterKit } from './kit.ts';

let kit: Awaited<ReturnType<typeof masterKit>>;
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; kit.close(); });

const HOST = 'box.tailnet-name.ts.net:47778';
const PAGE = { 'x-arra-peer-ip': '127.0.0.1', host: HOST, 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' };
type Asked = Array<[method: string, path: string]>;
const READS: Asked = [['GET', '/api/plugins/signal/status'], ['GET', '/api/memory/stats'], ['GET', '/api/plugins/skills/list']];
// As the pages send them: Skills "Add skill" and "Yes, remove", Signal "Make a pairing code", "Join", "Ask all", "What it offers" and "Unpair", the Export page's list and its Export button (through the host, or fetch with the same headers and body).
// And what the Sessions and Fleet Log pages and Signal's messages ask for.
const ACTS: Asked = [['GET', '/api/plugins/signal/chat'], ['GET', '/api/fleet-log/search'], ['GET', '/api/fleet-log/thread/abc'], ['GET', '/api/lens/sessions'], ['GET', '/api/lens/search'], ['GET', '/api/lens/sessions/abc'], ['POST', '/api/plugins/skills/add'], ['POST', '/api/plugins/skills/remove'], ['GET', '/api/plugins/skills/sources'], ['POST', '/api/plugins/signal/pair'], ['POST', '/api/plugins/signal/fed'],
  ['POST', '/api/plugins/signal/unpair'], ['GET', '/api/plugins/signal/peers/neo/tools'], ['GET', '/api/export/app/collections'], ['POST', '/api/export/app/run'], ['POST', '/api/plugins/oracle-dig'], ['POST', '/api/plugins/relic/sessions/sync'], ['POST', '/api/export/test-connection'], ['POST', '/api/indexer-daemon/index'], ['POST', '/api/watcher/start']];
const NEEDS_TOKEN = /^This needs the master token of this server, sent as a Bearer\. A login does not open it, and Studio sends no token: /;

/** Asks as that person's browser would, and gives back the data, or the sentence the page shows. */
async function shown(method: string, path: string, headers: Record<string, string>): Promise<unknown> {
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const ask = (to: string) => {
      const { pathname, search } = new URL(to, 'http://localhost');
      return kit.askServer(init.method ?? 'GET', pathname + search, { ...init, headers: { ...(init.headers as Record<string, string>), ...headers } });
    };
    const res = await ask(String(url));
    return res.status === 308 ? ask(res.headers.get('location')!) : res; // /api -> /api/v1, followed as a browser does
  }) as unknown as typeof fetch;
  const host = createHost('zz-page', { setTitle: () => {}, controls: null });
  try { return await host.fetchJson(path, method === 'GET' ? undefined : { method, body: '{}' }); } catch (error) { return (error as Error).message; }
}

const PEOPLE: Record<string, [headers: Record<string, string>, reads: RegExp | null]> = {
  'the owner by login': [{ ...PAGE, 'tailscale-user-login': 'boss@acme.test' }, null],
  'a member': [{ ...PAGE, 'tailscale-user-login': 'ann@acme.test' }, /^Admins only: ann@acme\.test is not listed in ARRA_ADMIN_LOGINS\.$/],
  'nobody logged in': [PAGE, /^Admins only\. Send the master token as a Bearer, or sign in through Tailscale as an admin\.$/],
  'the owner on a page of another site': [{ ...PAGE, 'tailscale-user-login': 'boss@acme.test', 'sec-fetch-site': 'cross-site' }, /^Refused: this request came from another site/],
};
for (const [person, [headers, reads]] of Object.entries(PEOPLE)) {
  const elsewhere = 'sec-fetch-site' in headers && headers['sec-fetch-site'] === 'cross-site';
  test(`${person}: ${reads ? 'a sentence that says why' : 'the data'}, and for a button that does something the sentence about the token${elsewhere ? ', or the same one' : ''}`, async () => {
    kit = await masterKit({ ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_MCP_HTTP_TOKEN: MASTER });
    for (const [method, path] of READS) {
      const got = await shown(method, path, headers);
      expect([path, got]).toEqual([path, reads ? expect.stringMatching(reads) : { plugin: expect.any(String) }]);
    }
    for (const [method, path] of ACTS) expect([path, await shown(method, path, headers)]).toEqual([path, expect.stringMatching(elsewhere && method !== 'GET' ? reads! : NEEDS_TOKEN)]);
    expect(kit.ran()).toBe(reads ? 0 : READS.length);
  });
}

test("a page's own request: no bearer, the browser's session cookie, and the login that tailscale serve adds", async () => {
  kit = await masterKit({ ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_MCP_HTTP_TOKEN: MASTER });
  const page = { ...PAGE, cookie: 'oracle_session=made-up', accept: 'application/json' };
  expect(await shown('GET', '/api/plugins/signal/status?limit=20', { ...page, 'tailscale-user-login': 'boss@acme.test' })).toEqual({ plugin: 'zz-acts' });
  expect(await shown('GET', '/api/plugins/signal/status?limit=20', page)).toMatch(/^Admins only\./); // the cookie alone opens nothing
});

test('a server with no owner configured says what to set', async () => {
  kit = await masterKit();
  expect(await shown('GET', '/api/plugins/signal/status', PAGE)).toMatch(/none is configured here: set ORACLE_MCP_HTTP_TOKEN or ARRA_ADMIN_LOGINS/);
});
