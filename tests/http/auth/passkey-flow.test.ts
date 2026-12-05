/** Enrol a passkey with a setup code, then sign in with it and get an oracle_session cookie. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SoftPasskey } from './soft-passkey.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-passkey-'));
process.env.ORACLE_DATA_DIR = dir;
const ORIGIN = 'https://arra.test';

let app: { handle: (r: Request) => Promise<Response> };
let store: typeof import('../../../src/auth/passkey-store.ts');

beforeAll(async () => {
  const { Elysia } = await import('elysia');
  const { default: authRoutes } = await import('../../../src/routes/auth/routes.gen.ts');
  store = await import('../../../src/auth/passkey-store.ts');
  app = new Elysia().use(authRoutes);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const post = (p: string, body: unknown, origin = ORIGIN, cookie = '') => app.handle(new Request(`http://localhost/api/auth${p}`, {
  method: 'POST', body: JSON.stringify(body ?? {}),
  headers: { 'content-type': 'application/json', origin, ...(cookie ? { cookie } : {}) },
}));

test('without a session or a setup code, enrolling is refused', async () => {
  const res = await post('/passkey/register/options', {});
  expect(res.status).toBe(401);
});

test('a setup code from this machine enrols a passkey, once', async () => {
  const { code } = store.createSetupCode();
  const key = await SoftPasskey.create();
  const opts = await (await post('/passkey/register/options', { setupCode: code })).json();
  expect(opts.options.rp.id).toBe('arra.test');
  const verify = await post('/passkey/register/verify', { setupCode: code, label: 'test key', response: await key.register(opts.options, ORIGIN) });
  expect(verify.status).toBe(200);
  expect((await verify.json()).passkey.rpId).toBe('arra.test');
  expect(store.listPasskeys()).toHaveLength(1);
  // the code is spent
  expect((await post('/passkey/register/options', { setupCode: code })).status).toBe(401);

  // sign in: the passkey answers, the server sets oracle_session
  const login = await (await post('/passkey/login/options', {})).json();
  const res = await post('/passkey/login/verify', { response: await key.login(login.options, ORIGIN) });
  expect(res.status).toBe(200);
  const cookie = res.headers.get('set-cookie') ?? '';
  expect(cookie).toContain('oracle_session=v2.');
  expect(cookie.toLowerCase()).toContain('secure');
  expect(store.listPasskeys()[0].lastUsedAt).not.toBeNull();
});

test('a challenge cannot be replayed, and a stranger passkey is refused', async () => {
  const known = await SoftPasskey.create();
  const { code } = store.createSetupCode();
  const reg = await (await post('/passkey/register/options', { setupCode: code })).json();
  await post('/passkey/register/verify', { setupCode: code, response: await known.register(reg.options, ORIGIN) });

  const login = await (await post('/passkey/login/options', {})).json();
  const answer = await known.login(login.options, ORIGIN);
  expect((await post('/passkey/login/verify', { response: answer })).status).toBe(200);
  expect((await post('/passkey/login/verify', { response: answer })).status).toBe(400); // replay

  const stranger = await SoftPasskey.create();
  const again = await (await post('/passkey/login/options', {})).json();
  expect((await post('/passkey/login/verify', { response: await stranger.login(again.options, ORIGIN) })).status).toBe(401);
});

test('plain http on a real host name is refused with the tailscale serve hint', async () => {
  const res = await post('/passkey/login/options', {}, 'http://m5.example.ts.net:47944');
  expect(res.status).toBe(400);
  expect((await res.json()).error).toContain('tailscale serve');
});

test('setup codes are only for a direct localhost request', async () => {
  const res = await app.handle(new Request('http://localhost/api/auth/passkey/setup-code', { headers: { 'x-forwarded-for': '100.64.0.9' } }));
  expect(res.status).toBe(403);
});
