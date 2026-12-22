/** scope=retro-file with no path from a named space that is not an admin (#3388): a retrospective of its own project is indexed, any other file is a 403. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, expect, mock, test } from 'bun:test';
import { Elysia } from 'elysia';
import reindexRoute from '@/routes/indexer/reindex.ts';
import { createTenantFetch, TENANT_HEADER } from '@/middleware/tenant.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = fs.realpathSync(tempDir('arra-reindex-retro-'));
const put = (rel: string) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '# Retro\n\nnotes'); return f; };
const own = put('github.com/acme/one-oracle/ψ/memory/retrospectives/2026-12/a.md');
const foreign = put('github.com/other/their-oracle/ψ/memory/retrospectives/2026-12/b.md');
const shared = put('ψ/memory/retrospectives/2026-12/c.md');
const notRetro = put('github.com/acme/one-oracle/ψ/memory/learnings/d.md');
fs.symlinkSync(foreign, path.join(root, 'github.com/acme/one-oracle/ψ/memory/retrospectives/2026-12/link.md'));
afterAll(() => fs.rmSync(root, { recursive: true }));

const runRetroFile = mock(async (_root: string, _file: string) => ({ ok: true, documents: 1 } as any));
function post(tenant: string | undefined, filePath: string, admin = false) {
  const app = new Elysia().use(reindexRoute.with({
    resolveRepoRoot: () => root, runFull: async () => ({ ok: true } as any), runRetros: async () => ({ ok: true } as any), runRetroFile, isAdmin: () => admin,
  }));
  return createTenantFetch((request) => app.handle(request))(new Request('http://local/api/indexer/reindex', {
    method: 'POST', headers: { 'content-type': 'application/json', ...(tenant ? { [TENANT_HEADER]: tenant } : {}) }, body: JSON.stringify({ scope: 'retro-file', filePath }),
  }));
}

test('a retrospective of the space\'s own project is indexed from that project', async () => {
  runRetroFile.mockClear();
  const res = await post('acme', own);
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true, documents: 1, ownProjects: ['github.com/acme/one-oracle'] });
  expect(runRetroFile).toHaveBeenCalledWith(path.join(root, 'github.com/acme/one-oracle'), own);
});

test('another project\'s file, the shared root vault\'s, a non-retro file and a link out of the vault are refused', async () => {
  runRetroFile.mockClear();
  for (const file of [foreign, shared, notRetro, path.join(path.dirname(own), 'link.md'), path.join(root, 'missing.md')]) {
    const res = await post('acme', file);
    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toContain(root);
  }
  expect(runRetroFile).not.toHaveBeenCalled();
});

test('an admin and the default space keep the root-relative behaviour', async () => {
  runRetroFile.mockClear();
  expect((await post('acme', shared, true)).status).toBe(200);
  expect((await post(undefined, shared)).status).toBe(200);
  expect(runRetroFile.mock.calls).toEqual([[root, shared], [root, shared]]);
});
