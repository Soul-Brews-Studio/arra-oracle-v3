// Without a path, reindex and scan stay in the caller's own space and are not admin routes.
import { expect, test } from 'bun:test';
import { SPACE, TENANTS_ONLY_ENV, post } from './admin-kit.ts';

for (const path of ['/api/indexer/reindex', '/api/indexer/scan']) {
  test(`${path}: a space token with no path reaches the handler`, async () => {
    expect((await post(TENANTS_ONLY_ENV, path, {}, SPACE)).status).toBe(200);
    expect((await post(TENANTS_ONLY_ENV, path, { scope: 'retros', types: ['md'] }, SPACE)).status).toBe(200);
  });
  test(`${path}: no body at all reaches the handler`, async () => {
    expect((await post(TENANTS_ONLY_ENV, path, undefined, SPACE)).status).toBe(200);
  });
  test(`${path}: an empty path counts as none`, async () => {
    expect((await post(TENANTS_ONLY_ENV, path, { repoRoot: '', sourcePath: '' }, SPACE)).status).toBe(200);
  });
}
