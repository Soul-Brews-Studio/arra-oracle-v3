/** POST /api/indexer/reindex with no path from a named space (#3388): its own projects unless the caller is an admin, who gets every project. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, expect, mock, test } from 'bun:test';
import { Elysia } from 'elysia';
import reindexRoute from '@/routes/indexer/reindex.ts';
import { createTenantFetch, TENANT_HEADER } from '@/middleware/tenant.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = tempDir('arra-reindex-scope-');
for (const project of ['github.com/acme/one-oracle', 'github.com/other/their-oracle']) fs.mkdirSync(path.join(root, project, 'ψ', 'memory'), { recursive: true });
afterAll(() => fs.rmSync(root, { recursive: true }));

function setup(admin: boolean) {
  const runFull = mock(async (_opts: { repoRoot?: string | null; append?: boolean; onlyProjects?: (p: string) => boolean }) => ({ ok: true } as any));
  const app = new Elysia().use(reindexRoute.with({
    resolveRepoRoot: () => root, runFull, runRetros: async () => ({ ok: true } as any), runRetroFile: async () => ({ ok: true } as any),
    isAdmin: () => admin,
  }));
  const fetcher = createTenantFetch((request) => app.handle(request));
  const post = async (tenant: string | undefined, body: unknown = {}) => {
    const res = await fetcher(new Request('http://local/api/indexer/reindex', {
      method: 'POST', headers: { 'content-type': 'application/json', ...(tenant ? { [TENANT_HEADER]: tenant } : {}) }, body: JSON.stringify(body),
    }));
    return { status: res.status, body: await res.json() as Record<string, any> };
  };
  return { runFull, post };
}

test('not an admin: one run that accepts the space\'s own projects only, append mode, no host path in the answer', async () => {
  const { runFull, post } = setup(false);
  const { status, body } = await post('acme', { append: false });
  expect(status).toBe(200);
  expect(body).toMatchObject({ ok: true, status: 'complete', append: true, ownProjects: ['github.com/acme/one-oracle'] });
  expect(JSON.stringify(body)).not.toContain(root);
  expect(runFull).toHaveBeenCalledTimes(1);
  const opts = runFull.mock.calls[0]![0];
  expect(opts.append).toBe(true);
  expect(opts.onlyProjects!('github.com/acme/one-oracle')).toBe(true);
  expect(opts.onlyProjects!('github.com/other/their-oracle')).toBe(false);
});

test('not an admin, started in the background: the answer names no host path either', async () => {
  const { post } = setup(false);
  const { body } = await post('acme', { wait: false });
  expect(body).toMatchObject({ ok: true, status: 'started', append: true });
  expect(body.repoRoot).toBeUndefined();
});

test('not an admin and no own project here: nothing runs', async () => {
  const { runFull, post } = setup(false);
  const { status, body } = await post('nobody');
  expect(status).toBe(200);
  expect(body).toMatchObject({ ok: true, ownProjects: [] });
  expect(runFull).not.toHaveBeenCalled();
});

test('an admin in a named space indexes every project under the root, as before', async () => {
  const { runFull, post } = setup(true);
  const { body } = await post('acme', { wait: false });
  expect(body.repoRoot).toBe(root);
  expect(runFull).toHaveBeenCalledWith({ repoRoot: root, append: false });
});

test('the default space indexes every project under the root, admin or not', async () => {
  const { runFull, post } = setup(false);
  const { body } = await post(undefined, { wait: false });
  expect(body.repoRoot).toBe(root);
  expect(runFull).toHaveBeenCalledWith({ repoRoot: root, append: false });
});
