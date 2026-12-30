// POST /api/indexer/reindex with no path, from a named space that is not an admin (#3388): a directory inside an own vault
// that is a link into another owner's vault brings nothing in; the vault's own files are still indexed.
import { afterAll, expect, test } from 'bun:test';
import { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { ingestKit } from './vaults-ingest-kit.ts';
import { linkInRoot, THEIRS, THEIR_NOTE } from './linked-vault-kit.ts';

const savedTokens = process.env.ORACLE_TENANT_TOKENS;
process.env.ORACLE_TENANT_TOKENS = 'acme=tok-a';
const kit = await ingestKit();
kit.put(THEIRS, THEIR_NOTE);
kit.put('github.com/acme/mixed-oracle/ψ/memory/resonance/mine.md', '# Mine\n\nthis vault\'s own note');
linkInRoot('github.com/acme/mixed-oracle/ψ/memory/learnings', 'github.com/other/their-oracle/ψ/memory/learnings');
afterAll(() => {
  kit.cleanup();
  if (savedTokens === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = savedTokens;
});

const fetcher = createTenantFetch((request) => kit.routes.handle(request));

test('a memory directory that links to another owner\'s is not indexed into the space', async () => {
  const res = await fetcher(new Request('http://local/api/indexer/reindex', {
    method: 'POST', headers: { 'content-type': 'application/json', [TENANT_HEADER]: 'acme', [TENANT_TOKEN_HEADER]: 'tok-a' }, body: '{}',
  }));
  expect(res.status).toBe(200);
  const files = [...new Set(kit.files('acme'))].sort();
  expect(files).toContain('github.com/acme/mixed-oracle/ψ/memory/resonance/mine.md');
  expect(files.filter((f) => f.endsWith('theirs.md'))).toEqual([]);
});
