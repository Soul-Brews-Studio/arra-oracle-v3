// Which credential starts an index run for which space (src/server/index-run-rule.ts): a space's token or API key speaks for that
// space alone, and for the default space only an admin does. Counted by the notes in the index, not only by the status.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { createTenantFetch, TENANT_API_KEY_HEADER, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { ingestKit } from './vaults-ingest-kit.ts';

const ENV: Record<string, string | undefined> = {
  ORACLE_MCP_HTTP_TOKEN: 'master-for-tests', ORACLE_TENANT_TOKENS: 'default=tok-default,acme=tok-acme', ORACLE_TENANT_API_KEYS: 'birch=key-birch,default=key-default',
  ARRA_API_KEY: undefined, ARRA_API_TOKEN: undefined, ARRA_ADMIN_LOGINS: undefined, ORACLE_PRIVATE_SPACES: undefined,
};
const put = (values: Record<string, string | undefined>) => { for (const [k, v] of Object.entries(values)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
const saved = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
put(ENV);
const kit = await ingestKit();
kit.put('github.com/birch/app/ψ/memory/learnings/birch-note.md', '# Birch note\n\nthe harbor opens at nine');
kit.put('github.com/cedar/app/ψ/memory/learnings/cedar-note.md', '# Cedar note\n\nthe ferry leaves at ten');
const { runningIngest } = await import('@/indexer/vault-ingest.ts');
const sync = (await import('@/routes/vault/sync.ts')).default;
const SPACES = ['default', 'acme', 'birch', 'cedar']; // cedar has no token and no key
for (const id of SPACES) kit.dbMod.sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, 'active', 1, 1)").run(id, id);
afterAll(() => { kit.cleanup(); put(saved); });

let copies = 0;
const app = new Elysia().use(kit.routes as never).use(sync.with({ migrate: () => { copies++; return { reposFound: 1, filesCopied: 0, repos: [], skipped: [], symlinked: [] }; } }));
const fetcher = createTenantFetch((request) => app.handle(request));
const post = async (path: string, body: unknown, headers: Record<string, string>) => {
  const res = await fetcher(new Request(`http://local/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
  const answer = await res.json() as { error?: string };
  for (let i = 0; i < 400 && runningIngest(); i++) await new Promise((r) => setTimeout(r, 25));
  return { status: res.status, error: answer.error ?? '' };
};
const ingest = (space: string, project: string, headers: Record<string, string>) => post('indexer/vaults/ingest', { projects: [project], space }, headers);
const indexed = () => Object.fromEntries(SPACES.map((space) => [space, kit.files(space).map((file) => file.split('/').pop())]).filter(([, files]) => files!.length));
beforeEach(() => { put(ENV); copies = 0; kit.dbMod.sqlite.run('DELETE FROM oracle_documents'); });

const MASTER = { authorization: 'Bearer master-for-tests' };
const DEFAULT_TOKEN = { [TENANT_TOKEN_HEADER]: 'tok-default' };
const ACME = { [TENANT_HEADER]: 'acme', [TENANT_TOKEN_HEADER]: 'tok-acme' };
const BIRCH = { [TENANT_API_KEY_HEADER]: 'key-birch' };

test("the default space's own token or API key starts no run of the default space; the master token does", async () => {
  const callers = [DEFAULT_TOKEN, { ...DEFAULT_TOKEN, [TENANT_HEADER]: 'default' }, { ...DEFAULT_TOKEN, [TENANT_API_KEY_HEADER]: 'key-default' }];
  for (const headers of callers) {
    for (const answer of [await post('indexer/reindex', {}, headers), await post('vault/sync', {}, headers), await ingest('default', 'github.com/acme/one-oracle', headers)]) {
      expect(answer.status).toBe(403);
      expect(answer.error).toContain('for admins');
    }
  }
  expect([indexed(), copies]).toEqual([{}, 0]);
  expect((await post('vault/sync', {}, MASTER)).status).toBe(200);
  expect((await ingest('default', 'github.com/acme/one-oracle', MASTER)).status).toBe(200);
  expect([indexed(), copies]).toEqual([{ default: ['own-note.md'] }, 1]);
});

test('an ingest asks about the space its body names, whatever space the header names', async () => {
  put({ ORACLE_TENANT_TOKENS: 'acme=tok-acme' }); // default has no token here, so the token check before the rule has nothing to refuse
  for (const [space, project] of [['default', 'github.com/acme/one-oracle'], ['cedar', 'github.com/cedar/app']] as const) {
    expect([space, (await ingest(space, project, ACME)).status]).toEqual([space, 403]);
  }
  expect(indexed()).toEqual({});
  expect((await ingest('acme', 'github.com/acme/one-oracle', ACME)).status).toBe(200);
  expect(indexed()).toEqual({ acme: ['own-note.md'] });
});

test("a space's API key starts that space's run and no other space's", async () => {
  expect((await ingest('cedar', 'github.com/cedar/app', BIRCH)).status).toBe(403);
  expect((await ingest('cedar', 'github.com/cedar/app', { authorization: 'Bearer key-birch' })).status).toBe(403);
  expect(indexed()).toEqual({});
  expect((await ingest('birch', 'github.com/birch/app', BIRCH)).status).toBe(200);
  expect(indexed()).toEqual({ birch: ['birch-note.md'] });
});
