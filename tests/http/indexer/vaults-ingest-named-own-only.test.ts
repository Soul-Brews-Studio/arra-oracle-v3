// POST /api/indexer/vaults/ingest (#3388): a named space that is not an admin picks only its own projects; only an admin picks any,
// into the default space too.
import { afterAll, expect, test } from 'bun:test';
import { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { MASTER, asMaster } from '@tests/connect/kit.ts';
import { ingestKit } from './vaults-ingest-kit.ts';

const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, master: process.env.ORACLE_MCP_HTTP_TOKEN };
process.env.ORACLE_TENANT_TOKENS = 'acme=tok-a';
process.env.ORACLE_MCP_HTTP_TOKEN = MASTER;
const kit = await ingestKit();
kit.put('github.com/other/their-oracle/ψ/memory/learnings/theirs.md', '# Theirs\n\nanother owner wrote this');
const { runningIngest } = await import('@/indexer/vault-ingest.ts');
const now = Date.now();
kit.dbMod.sqlite.prepare("INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES ('acme', 'Acme', 'active', ?, ?)").run(now, now);
afterAll(() => {
  kit.cleanup();
  for (const [k, v] of [['ORACLE_TENANT_TOKENS', saved.tokens], ['ORACLE_MCP_HTTP_TOKEN', saved.master]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

const ACME = { [TENANT_HEADER]: 'acme', [TENANT_TOKEN_HEADER]: 'tok-a' };
const fetcher = createTenantFetch((request) => kit.routes.handle(request));
const ingest = async (headers: Record<string, string>, projects: string[]) => {
  const res = await fetcher(new Request('http://local/api/indexer/vaults/ingest', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ projects }),
  }));
  const body = await res.json() as Record<string, any>;
  for (let i = 0; i < 400 && runningIngest(); i++) await new Promise((r) => setTimeout(r, 25));
  return { status: res.status, body };
};
const has = (space: string, name: string) => kit.files(space).some((f) => f.endsWith(name));

test('a named space is refused another owner\'s project, found here or not, and nothing is ingested', async () => {
  const mixed = await ingest(ACME, ['github.com/acme/one-oracle', 'github.com/other/their-oracle']);
  expect(mixed.status).toBe(403);
  expect(mixed.body).toMatchObject({ ok: false, notOwn: ['github.com/other/their-oracle'] });
  const missing = await ingest(ACME, ['github.com/other/not-here']);
  expect(missing.status).toBe(403);
  expect(missing.body.notOwn).toEqual(['github.com/other/not-here']);
  expect(kit.files('acme')).toEqual([]);
});

test('a named space ingests its own project', async () => {
  const res = await ingest(ACME, ['github.com/acme/one-oracle']);
  expect(res.status).toBe(200);
  expect(has('acme', 'own-note.md')).toBe(true);
  expect(has('acme', 'theirs.md')).toBe(false);
});

test('an admin ingests any project into a named space', async () => {
  const res = await ingest({ ...ACME, ...asMaster() }, ['github.com/other/their-oracle']);
  expect(res.status).toBe(200);
  expect(has('acme', 'theirs.md')).toBe(true);
});

test('the default space picks any project, asked by an admin', async () => {
  expect((await ingest({}, ['github.com/other/their-oracle'])).status).toBe(401);
  expect(kit.files('default')).toEqual([]);
  const res = await ingest(asMaster(), ['github.com/other/their-oracle']);
  expect(res.status).toBe(200);
  expect(has('default', 'theirs.md')).toBe(true);
});
