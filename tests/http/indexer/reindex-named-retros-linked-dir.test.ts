// scope=retros with no path, from a named space that is not an admin (#3388): a retrospectives directory that is a link
// into another owner's vault brings nothing in.
import { afterAll, expect, test } from 'bun:test';
import { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { ingestKit } from './vaults-ingest-kit.ts';
import { linkInRoot } from './linked-vault-kit.ts';

const RETRO = (who: string) => `# ${who} retro\n\n## Summary\n\n${who}: a section long enough for the retro parser to keep it as a document`;
const savedTokens = process.env.ORACLE_TENANT_TOKENS;
process.env.ORACLE_TENANT_TOKENS = 'acme=tok-a';
const kit = await ingestKit();
kit.put('github.com/acme/one-oracle/ψ/memory/retrospectives/2026-12/21/10.00_own.md', RETRO('Own'));
kit.put('github.com/other/their-oracle/ψ/memory/retrospectives/2026-12/21/10.00_theirs.md', RETRO('Their'));
linkInRoot('github.com/acme/two-oracle/ψ/memory/retrospectives', 'github.com/other/their-oracle/ψ/memory/retrospectives');
afterAll(() => {
  kit.cleanup();
  if (savedTokens === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = savedTokens;
});

const fetcher = createTenantFetch((request) => kit.routes.handle(request));

test('only retrospectives that really sit in an own vault land in the space', async () => {
  const res = await fetcher(new Request('http://local/api/indexer/reindex', {
    method: 'POST', headers: { 'content-type': 'application/json', [TENANT_HEADER]: 'acme', [TENANT_TOKEN_HEADER]: 'tok-a' }, body: JSON.stringify({ scope: 'retros' }),
  }));
  expect(res.status).toBe(200);
  expect([...new Set(kit.files('acme'))]).toEqual(['github.com/acme/one-oracle/ψ/memory/retrospectives/2026-12/21/10.00_own.md']);
});
