// The gate in front of the indexer routes: a reindex without a path goes on to the route, which has a rule of its own
// (index-run-is-admin.test.ts); a scan is an admin's with and without a path.
import { expect, test } from 'bun:test';
import { ADMIN_ENV, SPACE, TENANTS_ONLY_ENV, asMaster, post } from './admin-kit.ts';

const BODIES = [{}, { scope: 'retros', types: ['md'] }, undefined, { repoRoot: '', sourcePath: '' }]; // an empty path counts as none

test('/api/indexer/reindex: a space token with no path reaches the route', async () => {
  for (const body of BODIES) expect((await post(TENANTS_ONLY_ENV, '/api/indexer/reindex', body, SPACE)).status).toBe(200);
});

test('/api/indexer/scan: an admin only, with no path too', async () => {
  for (const body of BODIES) {
    expect((await post(TENANTS_ONLY_ENV, '/api/indexer/scan', body, SPACE)).status).toBe(403);
    expect((await post(ADMIN_ENV, '/api/indexer/scan', body)).status).toBe(401);
    expect((await post(ADMIN_ENV, '/api/indexer/scan', body, asMaster())).status).toBe(200);
  }
});
