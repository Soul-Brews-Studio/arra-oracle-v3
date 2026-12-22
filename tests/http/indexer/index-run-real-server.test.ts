// The real server with notes under its root: who may start a run over its projects, asked over HTTP by every kind of caller.
// Counted by what came of it: rows in the database, notes in the vault, file names in the answer.
import { Database } from 'bun:sqlite';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, type StartedServer } from '@tests/_support/started-server.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = tempDir('zz-index-run-'), data = join(root, 'data'), code = join(root, 'code');
const MASTER = 'made-up-master', NOTE = 'zz-made-up-note';
let server: StartedServer;
beforeAll(async () => {
  for (const dir of [code, join(code, 'github.com/acme/app')]) {
    mkdirSync(join(dir, 'ψ/memory/learnings'), { recursive: true });
    writeFileSync(join(dir, 'ψ/memory/learnings', `${NOTE}.md`), '# A made-up note\n\nThe harbor opens at nine.\n');
  }
  server = await startServer({ timeoutMs: 45_000, env: { HOME: join(root, 'home'), ORACLE_DATA_DIR: data, ORACLE_DB_PATH: join(data, 'oracle.db'), ORACLE_REPO_ROOT: code, GHQ_ROOT: code, ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0',
    ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: '', ARRA_API_KEY: '', ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_TENANT_TOKENS: '{"acme":"made-up-acme"}', ORACLE_PRIVATE_SPACES: '' } });
}, 60_000);
afterAll(async () => { await server?.stop(); });

const RUNS: Array<[path: string, body: Record<string, unknown> | undefined]> = [
  ['indexer/reindex', undefined], ['indexer/reindex', {}], ['indexer/reindex', { append: true }], ['indexer/reindex', { scope: 'retros' }], ['indexer/reindex', { repoRoot: code }],
  ['indexer/start', { model: 'bge-m3' }], ['vector/index/start', { model: 'bge-m3' }], ['indexer/scan', undefined], ['indexer/scan', {}], ['indexer/scan', { sourcePath: code }],
  ['indexer/vaults/ingest', { projects: ['github.com/acme/app'] }], ['vault/sync', undefined], ['vault/sync', {}], ['vault/sync', { reindex: true }], ['vault/sync', { dryRun: true }],
];
const login = (who: string) => ({ 'tailscale-user-login': who, 'x-forwarded-for': '100.64.0.7' });
const studio = { 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' };
const REFUSED: Record<string, Record<string, string>> = {
  nobody: {}, 'a wrong token': { authorization: 'Bearer made-up-wrong' }, 'a login that is no admin': { ...login('ann@acme.test'), ...studio },
  "an admin's login, from another site's page": { ...login('boss@acme.test'), 'sec-fetch-site': 'cross-site', origin: 'https://zz.example.test' },
  'a named space without its token': { 'x-oracle-tenant': 'acme' }, 'a space that has no token': { 'x-oracle-tenant': 'cedar' }, 'the token of a space, no space named': { 'x-oracle-tenant-token': 'made-up-acme' },
};
const post = async (path: string, body: unknown, headers: Record<string, string>) => {
  const res = await fetch(`${server.baseUrl}/api/${path}`, { method: 'POST', redirect: 'manual', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: res.status, text: await res.text() };
};
const rows = () => { const db = new Database(join(data, 'oracle.db'), { readonly: true }); try { return db.query<{ tenant: string; n: number }, []>('SELECT tenant_id AS tenant, count(*) AS n FROM oracle_documents GROUP BY 1').all(); } finally { db.close(); } };

for (const [who, headers] of Object.entries(REFUSED)) {
  test(`${who}: every run is refused, and nothing came of it`, async () => {
    for (const [path, body] of RUNS) {
      const { status, text } = await post(`v1/${path}`, body, headers);
      expect([who, path, body, [400, 401, 403].includes(status), text.includes(NOTE), text.includes('github.com/acme/app')]).toEqual([who, path, body, true, false, false]);
      const old = await post(path, body, headers); // the old address: refused, or sent on to the new one
      expect([path, [308, 400, 401, 403].includes(old.status), old.text.includes(NOTE)]).toEqual([path, true, false]);
    }
    expect(rows()).toEqual([]);
  }, 30_000);
}

test("a named space with its token: its own projects only, no list of the server's files", async () => {
  const acme = { 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 'made-up-acme' };
  expect((await post('v1/indexer/scan', {}, acme)).status).toBe(403);
  expect((await post('v1/indexer/start', {}, acme)).status).toBe(403);
  const run = await post('v1/indexer/reindex', {}, acme);
  expect([run.status, JSON.parse(run.text).ownProjects]).toEqual([200, ['github.com/acme/app']]);
  expect(rows().map(({ tenant }) => tenant)).toEqual(['acme']);
}, 30_000);

test("the admin's login from Studio's own page, and the master token: every project", async () => {
  const scan = await post('v1/indexer/scan', {}, { ...login('boss@acme.test'), ...studio });
  expect([scan.status, scan.text.includes(NOTE)]).toEqual([200, true]);
  expect((await post('v1/indexer/reindex', { append: true }, { ...login('boss@acme.test'), ...studio })).status).toBe(200);
  expect(rows().map(({ tenant }) => tenant).sort()).toEqual(['acme', 'default']);
  const master = { authorization: `Bearer ${MASTER}` };
  expect((await post('v1/indexer/reindex', { append: true }, master)).status).toBe(200);
  const dry = await post('v1/vault/sync', { dryRun: true }, master);
  expect(dry.text).toContain('Vault not initialized'); // past the rule: this made-up server has no vault
}, 60_000);
