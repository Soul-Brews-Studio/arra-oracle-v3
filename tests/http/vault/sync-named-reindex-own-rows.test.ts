/** #3388: the reindex a named space's vault sync starts, with the real indexer: that space's own projects only, into that space. */
import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { createTenantFetch, TENANT_HEADER } from '@/middleware/tenant.ts';
import { ingestKit } from '../indexer/vaults-ingest-kit.ts';

const kit = await ingestKit();
kit.put('github.com/other/their-oracle/ψ/memory/learnings/theirs.md', '# Theirs\n\nanother owner wrote this');
kit.put('ψ/memory/learnings/shared.md', '# Shared\n\nthe root vault is nobody\'s own');
const { default: route } = await import('@/routes/vault/sync.ts');
afterAll(kit.cleanup);

test('only the own projects\' notes land in the space; the default space gets nothing', async () => {
  const migrate = () => ({ reposFound: 1, filesCopied: 1, repos: [], skipped: [], symlinked: [] });
  const spawnIndexer = () => { throw new Error('the whole-vault reindex must not start'); };
  const app = new Elysia().use(route.with({ migrate, spawnIndexer }));
  const res = await createTenantFetch((request) => app.handle(request))(new Request('http://local/api/vault/sync', {
    method: 'POST', headers: { 'content-type': 'application/json', [TENANT_HEADER]: 'acme' }, body: JSON.stringify({ reindex: true }),
  }));
  expect(await res.json()).toMatchObject({ ok: true, reindex: true, reindexScope: 'own-projects' });
  for (let i = 0; i < 200 && kit.files('acme').length < 2; i++) await new Promise((r) => setTimeout(r, 25));
  await new Promise((r) => setTimeout(r, 100));
  expect(kit.files('acme').sort()).toEqual([
    'github.com/acme/one-oracle/ψ/memory/learnings/own-note.md',
    'github.com/acme/two-oracle/ψ/memory/learnings/other.md',
  ]);
  expect(kit.files('default')).toEqual([]);
});
