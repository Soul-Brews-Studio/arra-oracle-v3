// POST /api/indexer/reindex with no path, from a named space that is not an admin (#3388): a ψ, or a directory in it, that
// links into a PRIVATE space's vault brings none of that space's notes in.
import { afterAll, expect, test } from 'bun:test';
import { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { ingestKit } from './vaults-ingest-kit.ts';
import { linkInRoot } from './linked-vault-kit.ts';

const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, priv: process.env.ORACLE_PRIVATE_SPACES };
process.env.ORACLE_TENANT_TOKENS = 'acme=tok-a,secretroom=tok-s';
process.env.ORACLE_PRIVATE_SPACES = 'secretroom';
const kit = await ingestKit();
kit.put('github.com/secretroom/x-oracle/ψ/memory/learnings/priv.md', '# Private\n\na private space wrote this');
linkInRoot('github.com/acme/whole-oracle/ψ', 'github.com/secretroom/x-oracle/ψ');
linkInRoot('github.com/acme/part-oracle/ψ/memory/learnings', 'github.com/secretroom/x-oracle/ψ/memory/learnings');
afterAll(() => {
  kit.cleanup();
  for (const [k, v] of [['ORACLE_TENANT_TOKENS', saved.tokens], ['ORACLE_PRIVATE_SPACES', saved.priv]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

const fetcher = createTenantFetch((request) => kit.routes.handle(request));

test('a link into a private space\'s vault is not followed for another space', async () => {
  const res = await fetcher(new Request('http://local/api/indexer/reindex', {
    method: 'POST', headers: { 'content-type': 'application/json', [TENANT_HEADER]: 'acme', [TENANT_TOKEN_HEADER]: 'tok-a' }, body: '{}',
  }));
  expect(res.status).toBe(200);
  expect((await res.json() as { ownProjects: string[] }).ownProjects).not.toContain('github.com/acme/whole-oracle');
  expect(kit.files('acme').filter((f) => f.endsWith('priv.md'))).toEqual([]);
  expect(kit.files('acme').some((f) => f.endsWith('own-note.md'))).toBe(true);
});
