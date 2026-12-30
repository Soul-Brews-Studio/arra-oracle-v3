// The owner at the keyboard is a direct local request that no other site's page sent (#3388). A page from another origin, open in
// this machine's browser, gets no setup code and cannot enrol; a code typed by hand still works from anywhere.
import { beforeAll, expect, test } from 'bun:test';
import { tempDir } from '@tests/_support/temp-dir.ts';

process.env.ORACLE_DATA_DIR = tempDir('arra-passkey-origin-');
const BASE = 'http://localhost:47778';
const HOSTED = 'https://studio.buildwithoracle.com';

let app: { handle: (r: Request) => Promise<Response> };
let store: typeof import('@/auth/passkey-store.ts');

beforeAll(async () => {
  const { Elysia } = await import('elysia');
  const { default: authRoutes } = await import('@/routes/auth/routes.gen.ts');
  store = await import('@/auth/passkey-store.ts');
  app = new Elysia().use(authRoutes);
});

const local = (extra: Record<string, string>) => ({ 'x-arra-peer-ip': '127.0.0.1', host: 'localhost:47778', ...extra });
const setupCode = (headers: Record<string, string>) => app.handle(new Request(`${BASE}/api/auth/passkey/setup-code`, { headers: local(headers) }));
const options = (headers: Record<string, string>, body: unknown = {}) => app.handle(new Request(`${BASE}/api/auth/passkey/register/options`, {
  method: 'POST', body: JSON.stringify(body), headers: local({ 'content-type': 'application/json', ...headers }),
}));

const OTHER_SITE: Array<[string, Record<string, string>]> = [
  ['a hosted page, cross-site', { origin: HOSTED, 'sec-fetch-site': 'cross-site' }],
  ['a dev page on another port, same-site', { origin: 'http://localhost:3000', 'sec-fetch-site': 'same-site' }],
  ['another origin with no Sec-Fetch-Site', { origin: HOSTED }],
  ['a sandboxed frame', { origin: 'null' }],
];

test('the setup code goes to a direct local request: a terminal, or the page this server serves', async () => {
  expect((await setupCode({})).status).toBe(200);
  expect((await setupCode({ origin: BASE, 'sec-fetch-site': 'same-origin' })).status).toBe(200);
  expect((await setupCode({ 'sec-fetch-site': 'none' })).status).toBe(200);
});

test.each(OTHER_SITE)('no setup code for %s', async (_name, headers) => {
  const res = await setupCode(headers);
  expect(res.status).toBe(403);
  expect(JSON.stringify(await res.json())).not.toMatch(/"code"/);
});

test.each(OTHER_SITE)('with auth off, enrolling without a code is refused for %s', async (_name, headers) => {
  expect((await options(headers)).status).toBe(401);
});

test('with auth off, the page this server serves may still enrol without a code', async () => {
  expect((await options({ origin: BASE, 'sec-fetch-site': 'same-origin' })).status).toBe(200);
});

test('a code typed by hand still opens enrolment from another origin', async () => {
  const { code } = store.createSetupCode();
  expect((await options({ origin: HOSTED, 'sec-fetch-site': 'cross-site' }, { setupCode: code })).status).toBe(200);
});
