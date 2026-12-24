// POST /api/indexer/reindex with no path, from a named space that is not an admin, with the real indexer: the space's own
// projects are indexed into it and nobody else's (#3388). An admin's run of the default space still indexes the whole root.
import { afterAll, expect, test } from 'bun:test';
import { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { ingestKit } from './vaults-ingest-kit.ts';

const MASTER = 'master-for-tests'; // not from the connect kit: it loads the config before the fixture sets the paths
const asMaster = () => ({ authorization: `Bearer ${MASTER}` });
const savedTokens = process.env.ORACLE_TENANT_TOKENS, savedMaster = process.env.ORACLE_MCP_HTTP_TOKEN;
process.env.ORACLE_MCP_HTTP_TOKEN = MASTER;
process.env.ORACLE_TENANT_TOKENS = 'acme=tok-a';
const kit = await ingestKit();
kit.put('github.com/acme/two-oracle/ψ/memory/learnings/own-note.md', '# Own note two\n\nthe same file name in a second own vault');
kit.put('ψ/memory/learnings/shared.md', '# Shared\n\nthe root vault is nobody\'s own');
kit.put('github.com/other/their-oracle/ψ/memory/learnings/theirs.md', '# Theirs\n\nanother owner wrote this');
afterAll(() => {
  kit.cleanup();
  if (savedTokens === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = savedTokens;
  if (savedMaster === undefined) delete process.env.ORACLE_MCP_HTTP_TOKEN; else process.env.ORACLE_MCP_HTTP_TOKEN = savedMaster;
});

const fetcher = createTenantFetch((request) => kit.routes.handle(request));
const reindex = (headers: Record<string, string>) => fetcher(new Request('http://local/api/indexer/reindex', {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({}),
}));

test('a named space indexes its own projects only, and is not shown the host path', async () => {
  const res = await reindex({ [TENANT_HEADER]: 'acme', [TENANT_TOKEN_HEADER]: 'tok-a' });
  const body = await res.json() as { ok: boolean; repoRoot?: string; ownProjects: string[] };
  expect(res.status).toBe(200);
  expect(body.ok).toBe(true);
  expect(body.repoRoot).toBeUndefined();
  expect(body.ownProjects).toEqual(['github.com/acme/one-oracle', 'github.com/acme/two-oracle']);
  // the same file name in two own vaults stays two rows; the other owner's vault and the shared root vault are not there
  expect(kit.files('acme').sort()).toEqual([
    'github.com/acme/one-oracle/ψ/memory/learnings/own-note.md',
    'github.com/acme/two-oracle/ψ/memory/learnings/other.md',
    'github.com/acme/two-oracle/ψ/memory/learnings/own-note.md',
  ]);
  expect(kit.files('default')).toEqual([]);
});

test('an admin still indexes every project under the root into the default space', async () => {
  const res = await reindex(asMaster());
  expect(res.status).toBe(200);
  expect(kit.files('default').some((f) => f.endsWith('theirs.md'))).toBe(true);
});
