// scope=retros with no path, from a named space that is not an admin, with the real indexer: the retrospectives of its
// own projects only (#3388).
import { afterAll, expect, test } from 'bun:test';
import { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { ingestKit } from './vaults-ingest-kit.ts';

const savedTokens = process.env.ORACLE_TENANT_TOKENS;
process.env.ORACLE_TENANT_TOKENS = 'acme=tok-a';
const kit = await ingestKit();
kit.put('github.com/acme/one-oracle/ψ/memory/retrospectives/2026-12/21/10.00_own.md', '# Own retro\n\n## Summary\n\nours: a section long enough for the retro parser to keep it as a document');
kit.put('github.com/other/their-oracle/ψ/memory/retrospectives/2026-12/21/10.00_theirs.md', '# Their retro\n\n## Summary\n\ntheirs: a section long enough for the retro parser to keep it as a document');
kit.put('ψ/memory/retrospectives/2026-12/21/10.00_shared.md', '# Shared retro\n\n## Summary\n\nshared: a section long enough for the retro parser to keep it as a document');
afterAll(() => {
  kit.cleanup();
  if (savedTokens === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = savedTokens;
});

const fetcher = createTenantFetch((request) => kit.routes.handle(request));

test('only the own project\'s retrospectives land in the space', async () => {
  const res = await fetcher(new Request('http://local/api/indexer/reindex', {
    method: 'POST', headers: { 'content-type': 'application/json', [TENANT_HEADER]: 'acme', [TENANT_TOKEN_HEADER]: 'tok-a' }, body: JSON.stringify({ scope: 'retros' }),
  }));
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true, ownProjects: ['github.com/acme/one-oracle', 'github.com/acme/two-oracle'] });
  const files = [...new Set(kit.files('acme'))];
  expect(files).toEqual(['github.com/acme/one-oracle/ψ/memory/retrospectives/2026-12/21/10.00_own.md']);
  expect(kit.files('default')).toEqual([]);
});
