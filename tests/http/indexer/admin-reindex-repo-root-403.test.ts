// reindex pulls <repoRoot>/ψ/**.md from any path on the host into the caller's space: a path from the caller is admin-only.
import { expect, test } from 'bun:test';
import { ADMIN_ENV, SPACE, TENANTS_ONLY_ENV, asMaster, post } from './admin-kit.ts';

const PATH = '/api/indexer/reindex';

test('repoRoot from a space token is 403', async () => {
  expect((await post(TENANTS_ONLY_ENV, PATH, { repoRoot: '/etc' }, SPACE)).status).toBe(403);
});

test('repoRoot with no credential is 401', async () => {
  expect((await post(TENANTS_ONLY_ENV, PATH, { repoRoot: '/etc' })).status).toBe(401);
});

test('repoRoot in a body that is not valid JSON still counts (fail closed)', async () => {
  expect((await post(TENANTS_ONLY_ENV, PATH, undefined, SPACE, '{"repoRoot": "/etc"')).status).toBe(403);
});

test('repoRoot from the master token passes the gate', async () => {
  expect((await post(ADMIN_ENV, PATH, { repoRoot: '/tmp/x' }, asMaster())).status).toBe(200);
});
