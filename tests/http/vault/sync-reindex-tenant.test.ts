/** #3388: a named space's sync does not start the whole-vault reindex; the default space's does. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, expect, mock, test } from 'bun:test';
import { Elysia } from 'elysia';
import { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-vault-tenant-'));
process.env.ORACLE_DATA_DIR = tempRoot;
process.env.ORACLE_DB_PATH = path.join(tempRoot, 'oracle.db');
process.env.ORACLE_PRIVATE_SPACES = 'secretroom';
process.env.ORACLE_TENANT_TOKENS = 'secretroom=tok-s';
let route: any;
afterAll(() => fs.rmSync(tempRoot, { recursive: true, force: true }));
beforeAll(async () => { ({ default: route } = await import('@/routes/vault/sync.ts')); });

const result = { reposFound: 1, filesCopied: 1, repos: [], skipped: [], symlinked: [] };
function call(tenant: string | undefined, migrate: any, spawnIndexer: any) {
  const app = new Elysia().use(route.with({ migrate, spawnIndexer }));
  const fetcher = createTenantFetch((r) => app.handle(r));
  return fetcher(new Request('http://local/api/vault/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(tenant ? { [TENANT_HEADER]: tenant } : {}), ...(tenant === 'secretroom' ? { [TENANT_TOKEN_HEADER]: 'tok-s' } : {}) },
    body: JSON.stringify({ reindex: true }),
  }));
}

test('a named space\'s sync copies but does not start the reindex', async () => {
  const spawn = mock((_t?: string) => {});
  const res = await call('tenant-a', mock(() => result), spawn);
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(spawn).not.toHaveBeenCalled();
  expect(body.reindex).toBe(false);
  expect(body.reindexSkipped).toContain('default space only');
});

test('no tenant header starts the reindex', async () => {
  const spawn = mock(() => {});
  await call(undefined, mock(() => result), spawn);
  expect(spawn).toHaveBeenCalledTimes(1);
});

test('an explicit default header reindexes like no header', async () => {
  const spawn = mock(() => {});
  const res = await call('default', mock(() => result), spawn);
  const body = await res.json();
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(body.reindexSkipped).toBeUndefined();
});
