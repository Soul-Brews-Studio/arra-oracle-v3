// scan lists the files under any path on the host: a sourcePath from the caller is admin-only.
import { expect, test } from 'bun:test';
import { ADMIN_ENV, SPACE, TENANTS_ONLY_ENV, asMaster, post } from './admin-kit.ts';

const PATH = '/api/indexer/scan';

test('sourcePath from a space token is 403', async () => {
  expect((await post(TENANTS_ONLY_ENV, PATH, { sourcePath: '/etc' }, SPACE)).status).toBe(403);
});

test('sourcePath with no credential is 401', async () => {
  expect((await post(TENANTS_ONLY_ENV, PATH, { sourcePath: '/etc' })).status).toBe(401);
});

test('sourcePath from the master token passes the gate', async () => {
  expect((await post(ADMIN_ENV, PATH, { sourcePath: '/tmp/x' }, asMaster())).status).toBe(200);
});
