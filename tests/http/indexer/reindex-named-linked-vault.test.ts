// POST /api/indexer/reindex with no path, from a named space that is not an admin (#3388): an own project whose ψ is a
// link to another owner's vault is not the space's own. It is not listed, and the other owner's notes are not indexed.
import { afterAll, expect, test } from 'bun:test';
import { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { ingestKit } from './vaults-ingest-kit.ts';
import { linkInRoot, THEIRS, THEIR_NOTE } from './linked-vault-kit.ts';

const savedTokens = process.env.ORACLE_TENANT_TOKENS;
process.env.ORACLE_TENANT_TOKENS = 'acme=tok-a';
const kit = await ingestKit();
kit.put(THEIRS, THEIR_NOTE);
linkInRoot('github.com/acme/linked-oracle/ψ', 'github.com/other/their-oracle/ψ');
afterAll(() => {
  kit.cleanup();
  if (savedTokens === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = savedTokens;
});

const fetcher = createTenantFetch((request) => kit.routes.handle(request));

test('a ψ that links to another owner\'s vault is left out of the run', async () => {
  const res = await fetcher(new Request('http://local/api/indexer/reindex', {
    method: 'POST', headers: { 'content-type': 'application/json', [TENANT_HEADER]: 'acme', [TENANT_TOKEN_HEADER]: 'tok-a' }, body: '{}',
  }));
  expect(res.status).toBe(200);
  expect((await res.json() as { ownProjects: string[] }).ownProjects).toEqual(['github.com/acme/one-oracle', 'github.com/acme/two-oracle']);
  expect(kit.files('acme').sort()).toEqual([
    'github.com/acme/one-oracle/ψ/memory/learnings/own-note.md',
    'github.com/acme/two-oracle/ψ/memory/learnings/other.md',
  ]);
});
