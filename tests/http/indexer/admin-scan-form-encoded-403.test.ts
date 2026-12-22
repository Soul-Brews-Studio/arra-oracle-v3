// A form-urlencoded body decodes its keys, so a percent-encoded field name (repo%52oot) must not slip past the path gate (#3383).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { ADMIN_ENV, SPACE, TENANTS_ONLY_ENV, asMaster, post } from './admin-kit.ts';
import { mintFor, resetConnectTables } from '@tests/connect/kit.ts';

beforeAll(resetConnectTables);
afterAll(resetConnectTables);

const PATH = '/api/indexer/scan';
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const ENCODED = ['repo%52oot=%2Fetc', 'source%50ath=%2Fetc', 'sourcePath=%2Fetc', 'SOURCEPATH=%2Fetc', 'a=1&repo%52oot=%2Fetc'];

for (const raw of ENCODED) {
  test(`form body "${raw}" from a space token is 403`, async () => {
    expect((await post(TENANTS_ONLY_ENV, PATH, undefined, { ...FORM, ...SPACE }, raw)).status).toBe(403);
  });
  test(`form body "${raw}" with no credential in tenant-token mode is 401`, async () => {
    expect((await post(TENANTS_ONLY_ENV, PATH, undefined, FORM, raw)).status).toBe(401);
  });
  test(`form body "${raw}" from a member is 403`, async () => {
    const token = await mintFor('member@acme.test');
    expect((await post(ADMIN_ENV, PATH, undefined, { ...FORM, authorization: `Bearer ${token}` }, raw)).status).toBe(403);
  });
}

test('a form body with no path field is 403 too: a scan is an admin\'s', async () => {
  expect((await post(TENANTS_ONLY_ENV, PATH, undefined, { ...FORM, ...SPACE }, 'dryRun=1')).status).toBe(403);
});

test('a multipart body naming a path from a space token is 403', async () => {
  const form = new FormData();
  form.set('repoRoot', '/etc');
  const req = new Request(`http://local${PATH}`, { method: 'POST', body: form });
  const headers = { 'content-type': req.headers.get('content-type')!, ...SPACE };
  expect((await post(TENANTS_ONLY_ENV, PATH, undefined, headers, await req.text())).status).toBe(403);
});

test('an unknown content type with a body is treated as naming a path', async () => {
  expect((await post(TENANTS_ONLY_ENV, PATH, undefined, { 'content-type': 'text/plain', ...SPACE }, 'whatever')).status).toBe(403);
});

test('the master token may send the encoded form', async () => {
  expect((await post(ADMIN_ENV, PATH, undefined, { ...FORM, ...asMaster() }, 'repo%52oot=%2Ftmp%2Fx')).status).toBe(200);
});
