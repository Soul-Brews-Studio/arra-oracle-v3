// An index run over the server's roots is an admin act; a named space's own run takes that space's token. Each way in is
// asked with every kind of caller. The runs themselves are stubs.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import path from 'node:path';
import { Elysia } from 'elysia';
import { LOOPBACK, MASTER, asLogin, asMaster } from '@tests/connect/kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const dir = tempDir('arra-index-admin-');
const NAMES = ['ORACLE_DATA_DIR', 'ORACLE_DB_PATH', 'ORACLE_REPO_ROOT', 'GHQ_ROOT', 'ORACLE_TENANT_TOKENS', 'ORACLE_TENANT_API_KEYS', 'ORACLE_PRIVATE_SPACES', 'ORACLE_MCP_HTTP_TOKEN', 'ARRA_ADMIN_LOGINS', 'ARRA_API_KEY', 'ARRA_API_TOKEN', 'ORACLE_TENANT_ID'];
const saved = NAMES.map((name) => [name, process.env[name]] as const);
Object.assign(process.env, { ORACLE_DATA_DIR: dir, ORACLE_DB_PATH: path.join(dir, 'oracle.db'), ORACLE_REPO_ROOT: dir, GHQ_ROOT: dir });
const credentials = () => {
  for (const name of NAMES.slice(4)) delete process.env[name];
  Object.assign(process.env, { ORACLE_TENANT_TOKENS: '{"acme":"acme-secret","cedar":"cedar-secret"}', ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test' });
};
credentials();
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const reindex = (await import('@/routes/indexer/reindex.ts')).default;
const sync = (await import('@/routes/vault/sync.ts')).default;
const ingest = (await import('@/routes/indexer/vaults-ingest.ts')).default;

const did: string[] = [];
const run = (name: string) => async () => { did.push(name); return { ok: true } as any; };
const app = new Elysia()
  .use(reindex.with({ resolveRepoRoot: () => dir, runFull: run('full'), runRetros: run('retros'), runRetroFile: run('file') }))
  .use(sync.with({ migrate: () => { did.push('copy'); return { reposFound: 1, filesCopied: 1, repos: [], skipped: [], symlinked: [] }; }, spawnIndexer: () => { did.push('spawn'); }, reindexOwn: () => { did.push('own'); } }))
  .use(ingest as never);
const send = createTenantFetch((request) => app.handle(request));
const post = async (url: string, body: unknown, headers: Record<string, string>) => {
  const res = await send(new Request(`http://localhost${url}`, { method: 'POST', headers: { 'content-type': 'application/json', ...LOOPBACK, ...headers }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() as { ok: boolean; error?: string } };
};
const space = (name: string, token?: string) => ({ 'x-oracle-tenant': name, ...(token ? { 'x-oracle-tenant-token': token } : {}) });
const WAYS: Array<[string, string, Record<string, unknown>]> = [
  ['a reindex', '/api/indexer/reindex', {}],
  ['a retros reindex', '/api/indexer/reindex', { scope: 'retros' }],
  ['a retro-file reindex', '/api/indexer/reindex', { scope: 'retro-file', filePath: '/x.md' }],
  ['a sync with a reindex', '/api/vault/sync', { reindex: true }],
  ['a sync', '/api/vault/sync', {}],
  ['a dry run of a sync', '/api/vault/sync', { dryRun: true }],
  ['a vault ingest', '/api/indexer/vaults/ingest', { projects: ['github.com/acme/none'] }],
];
beforeEach(() => { credentials(); did.length = 0; });
afterAll(() => { for (const [name, value] of saved) if (value === undefined) delete process.env[name]; else process.env[name] = value; });

for (const [name, url, body] of WAYS) {
  test(`${name} of the default space: refused with a readable reason, nothing ran, unless the caller is an admin`, async () => {
    for (const headers of [{}, { 'x-oracle-tenant-token': 'acme-secret' }, asLogin('someone@acme.test')]) {
      const { status, body: answer } = await post(url, body, headers);
      expect([401, 403]).toContain(status);
      expect(answer.error).toContain('for admins');
    }
    expect(did).toEqual([]);
    for (const headers of [asMaster(), asLogin('boss@acme.test')]) expect([401, 403]).not.toContain((await post(url, body, headers)).status);
  });
}

for (const [name, url, body] of WAYS.slice(3).concat([WAYS[0]!])) {
  test(`${name} of a named space: that space's token or an admin`, async () => {
    process.env.ORACLE_TENANT_TOKENS = '{"acme":"acme-secret"}'; // cedar is a space without a token: nobody can show one
    const none = await post(url, body, space('cedar'));
    expect([401, 403]).toContain(none.status);
    expect(did).toEqual([]);
    expect([400, 401, 403]).toContain((await post(url, body, space('acme', 'cedar-secret'))).status);
    const own = await post(url, body, space('acme', 'acme-secret'));
    expect(own.body.error ?? '').not.toContain('needs that space');
    expect([401, 403]).not.toContain((await post(url, body, { ...space('acme', 'acme-secret'), ...asMaster() })).status);
  });
}

test('with no credential configured the person on this machine runs it, a caller from the network does not', async () => {
  for (const name of NAMES.slice(4)) delete process.env[name];
  expect((await post('/api/indexer/reindex', {}, {})).status).toBe(200);
  expect((await post('/api/vault/sync', { reindex: true }, {})).status).toBe(200);
  expect(did).toEqual(['full', 'copy', 'spawn']);
  expect((await post('/api/indexer/reindex', {}, { 'x-arra-peer-ip': '100.64.0.9' })).status).toBe(401);
});
