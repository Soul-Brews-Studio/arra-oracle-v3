// A retrospective in a shared folder says nothing of whose it is, so the default space's run takes it (src/indexer/first-indexed.ts). A private space's run over retrospectives reads
// those of its own projects, also when the caller has the server's token and names the folder: the owner would never get the rest into his index.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import path from 'node:path';
import { ingestKit } from './vaults-ingest-kit.ts';

const SET = { ORACLE_PRIVATE_SPACES: 'cedar', ORACLE_TENANT_TOKENS: 'cedar=tok-c' }, saved = Object.keys(SET).map((name) => [name, process.env[name]] as const), kit = await ingestKit(), ROOT = process.env.ORACLE_REPO_ROOT!, text = (what: string) => `# ${what} retro\n\n## Summary\n\n${what}: a section long enough for the retro parser to keep it as a document`;
const { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } = await import('@/middleware/tenant.ts'), { default: reindexRoute } = await import('@/routes/indexer/reindex.ts'), { indexRetroFile, indexRetrospectives } = await import('@/indexer/retro-index.ts'); // the kit sets the folders first
const SHARED = 'ψ/memory/retrospectives/2026-12/21/10.00_shared.md', THEIRS = 'github.com/other/their-oracle/ψ/memory/retrospectives/2026-12/21/10.00_theirs.md', OWN = 'github.com/cedar/one-oracle/ψ/memory/retrospectives/2026-12/21/10.00_own.md';
beforeAll(() => { Object.assign(process.env, SET); kit.put(SHARED, text('shared')); kit.put(THEIRS, text('theirs')); kit.put(OWN, text('ours')); });
afterAll(() => { for (const [name, value] of saved) if (value === undefined) delete process.env[name]; else process.env[name] = value; kit.cleanup(); });

const route = reindexRoute.with({ resolveRepoRoot: (root) => root ?? ROOT, runFull: async () => ({ ok: true } as never), runRetros: indexRetrospectives, runRetroFile: indexRetroFile, isAdmin: () => true, denied: () => null });
const run = async (space: string | undefined, body: Record<string, unknown>) => (await createTenantFetch((request) => route.handle(request))(new Request('http://local/api/indexer/reindex', {
  method: 'POST', headers: { 'content-type': 'application/json', ...(space ? { [TENANT_HEADER]: space, [TENANT_TOKEN_HEADER]: 'tok-c' } : {}) }, body: JSON.stringify(body),
}))).status;

test('a private space gets its own, and what is shared stays for the default space', async () => {
  for (const repoRoot of [undefined, ROOT]) expect(await run('cedar', { scope: 'retros', repoRoot })).toBe(200);
  for (const file of [SHARED, THEIRS]) for (const repoRoot of [undefined, ROOT]) expect([file, await run('cedar', { scope: 'retro-file', repoRoot, filePath: path.join(ROOT, file) })]).toEqual([file, 403]);
  expect([...new Set(kit.files('cedar'))]).toEqual([OWN]);
  expect(await run(undefined, { scope: 'retros', repoRoot: ROOT })).toBe(200);
  expect(kit.files('default')).toEqual(expect.arrayContaining([SHARED]));
});
