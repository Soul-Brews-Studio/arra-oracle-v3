// POST /api/indexer/vaults/ingest from a named space that is not an admin (#3388): a pick whose ψ is a link to another
// owner's vault is refused, and a directory inside an own vault that links into another's brings nothing in. An admin picks the vault by its own name.
import { afterAll, expect, test } from 'bun:test';
import { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { MASTER, asMaster } from '@tests/connect/kit.ts';
import { ingestKit } from './vaults-ingest-kit.ts';
import { linkInRoot, THEIRS, THEIR_NOTE } from './linked-vault-kit.ts';

const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, master: process.env.ORACLE_MCP_HTTP_TOKEN };
process.env.ORACLE_TENANT_TOKENS = 'acme=tok-a';
process.env.ORACLE_MCP_HTTP_TOKEN = MASTER;
const kit = await ingestKit();
kit.put(THEIRS, THEIR_NOTE);
kit.put('github.com/acme/mixed-oracle/ψ/memory/resonance/mine.md', '# Mine\n\nthis vault\'s own note');
linkInRoot('github.com/acme/mixed-oracle/ψ/memory/learnings', 'github.com/other/their-oracle/ψ/memory/learnings');
linkInRoot('github.com/acme/linked-oracle/ψ', 'github.com/other/their-oracle/ψ');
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
const theirs = () => kit.files('acme').filter((f) => f.endsWith('theirs.md'));

test('a pick whose ψ links to another owner\'s vault is refused', async () => {
  const res = await ingest(ACME, ['github.com/acme/linked-oracle']);
  expect(res.status).toBe(403);
  expect(res.body).toMatchObject({ ok: false, notOwn: ['github.com/acme/linked-oracle'] });
  expect(kit.files('acme')).toEqual([]);
});

test('a linked directory inside an own vault brings nothing in; the vault\'s own notes are ingested', async () => {
  const res = await ingest(ACME, ['github.com/acme/mixed-oracle']);
  expect(res.status).toBe(200);
  expect(kit.files('acme').some((f) => f.endsWith('mine.md'))).toBe(true);
  expect(theirs()).toEqual([]);
});

test('an admin ingests that vault by its own name; the linked name reports the vault as not ingested', async () => {
  const linked = await ingest({ ...ACME, ...asMaster() }, ['github.com/acme/linked-oracle']);
  expect(linked.status).toBe(200);
  expect(theirs()).toEqual([]);
  const own = await ingest({ ...ACME, ...asMaster() }, ['github.com/other/their-oracle']);
  expect(own.status).toBe(200);
  expect(theirs().length).toBeGreaterThan(0);
});
