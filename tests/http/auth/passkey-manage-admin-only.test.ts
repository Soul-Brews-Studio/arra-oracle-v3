/** Passkeys are store-wide (#3388): a session (one space) enrols and removes none; the master token does, and a setup code enrols. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { MASTER, asMaster } from '@tests/connect/kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const dir = tempDir('arra-passkey-admin-');
process.env.ORACLE_DATA_DIR = dir;
process.env.ORACLE_TENANT_TOKENS = '{"acme":"acme-secret"}'; // a server holding spaces: open local mode is off
process.env.ORACLE_MCP_HTTP_TOKEN = MASTER;

let app: { handle: (r: Request) => Promise<Response> };
let store: typeof import('@/auth/passkey-store.ts');
let session: string;

beforeAll(async () => {
  const { Elysia } = await import('elysia');
  const { default: authRoutes } = await import('@/routes/auth/routes.gen.ts');
  const { generateSessionToken } = await import('@/routes/auth/session.ts');
  store = await import('@/auth/passkey-store.ts');
  session = generateSessionToken();
  app = new Elysia().use(authRoutes);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const call = (method: string, p: string, headers: Record<string, string> = {}, body: unknown = {}) => app.handle(new Request(`http://localhost/api/auth${p}`, {
  method, headers: { 'content-type': 'application/json', origin: 'https://arra.test', ...headers }, ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
}));
const cookie = () => ({ cookie: `oracle_session=${session}` });

test('a session alone does not start enrolling a passkey', async () => {
  expect((await call('POST', '/passkey/register/options', cookie())).status).toBe(401);
});

test('a session alone does not remove a passkey', async () => {
  expect((await call('DELETE', '/passkeys/nope', cookie())).status).toBe(401);
});

test('the master token starts enrolling and reaches the remove route', async () => {
  expect((await call('POST', '/passkey/register/options', asMaster())).status).toBe(200);
  expect((await call('DELETE', '/passkeys/nope', asMaster())).status).toBe(404);
});

test('a space token is 403 on both', async () => {
  const space = { 'x-oracle-tenant-token': 'acme-secret' };
  expect((await call('POST', '/passkey/register/options', space)).status).toBe(401);
  expect((await call('DELETE', '/passkeys/nope', space)).status).toBe(403);
});

test('a live setup code still enrols, and the list and login options stay open', async () => {
  const { code } = store.createSetupCode();
  expect((await call('POST', '/passkey/register/options', {}, { setupCode: code })).status).toBe(200);
  expect((await call('GET', '/passkeys')).status).toBe(200);
  expect([401, 403]).not.toContain((await call('POST', '/passkey/login/options')).status); // 404: no passkey is enrolled yet
});
