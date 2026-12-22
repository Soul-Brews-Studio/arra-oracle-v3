// #3388: an all-spaces read by id (the gate let `*` through) skipped notPrivateSql, so a private space's row read by id.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createTenantFetch } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, dbMod, plant, root, setup, teardown } from './_read-owner-kit.ts';

beforeEach(async () => { await setup(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });
afterEach(teardown);
const txt = (r: any) => r.content[0].text as string;
const allSpaces = (input: { id: string }) => createTenantFetch(
  async () => Response.json(await handleRead(ctx, input)), () => null,
)(new Request('http://local/x', { headers: { 'X-Oracle-Tenant': '*' } })).then((r) => r.json() as Promise<any>);
function learning(id: string, tenant: string, file: string) {
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({ id, type: 'learning', sourceFile: file, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: tenant }).run();
}

test('all-spaces read by id: a private space row is not found, a public one is served', async () => {
  plant('ψ/memory/relic.md', 'RELIC-SECRET', 'relic', 'relic-1');
  plant('ψ/memory/cedar.md', 'CEDAR-OK', 'cedar', 'cedar-1');
  expect(txt(await allSpaces({ id: 'relic-1' }))).not.toContain('RELIC-SECRET');
  expect(txt(await allSpaces({ id: 'cedar-1' }))).toContain('CEDAR-OK');
});

test('all-spaces read by id: a learning row retargeted onto a private file is not found', async () => {
  plant('ψ/memory/relic.md', 'RELIC-SECRET', 'relic', 'relic-1');
  learning('maple-mine', 'maple', 'ψ/memory/relic.md');
  expect(txt(await allSpaces({ id: 'maple-mine' }))).not.toContain('RELIC-SECRET');
});

test('retargeted learning row: another spelling of the private file (capital psi) is not served, as any caller', async () => {
  plant('ψ/memory/relic.md', 'RELIC-SECRET', 'relic', 'relic-1');
  learning('maple-greek', 'maple', 'Ψ/memory/relic.md');
  expect(txt(await allSpaces({ id: 'maple-greek' }))).not.toContain('RELIC-SECRET');
  const named = await createTenantFetch(
    async () => Response.json(await handleRead(ctx, { id: 'maple-greek' })), () => 'maple',
  )(new Request('http://local/x', { headers: { 'X-Oracle-Tenant': 'maple' } })).then((r) => r.json() as Promise<any>);
  expect(txt(named)).not.toContain('RELIC-SECRET');
});

test('retargeted learning row on a private tenants dir file with no row of its own is not served to all-spaces', async () => {
  fs.mkdirSync(path.join(ctx.repoRoot, 'ψ/tenants/relic'), { recursive: true });
  fs.writeFileSync(path.join(ctx.repoRoot, 'ψ/tenants/relic/s.md'), 'RELIC-SECRET');
  learning('default-s', 'default', 'ψ/tenants/relic/s.md');
  expect(txt(await allSpaces({ id: 'default-s' }))).not.toContain('RELIC-SECRET');
});

test('all-spaces id read: a private tenants dir file is refused for a nested learnings path and for a non-learning row', async () => {
  fs.mkdirSync(path.join(ctx.repoRoot, 'ψ/tenants/relic/ψ/memory/learnings'), { recursive: true });
  fs.writeFileSync(path.join(ctx.repoRoot, 'ψ/tenants/relic/ψ/memory/learnings/t.md'), 'RELIC-SECRET');
  learning('nested', 'default', 'ψ/tenants/relic/ψ/memory/learnings/t.md');
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({ id: 'retro-1', type: 'retro', sourceFile: 'ψ/tenants/relic/ψ/memory/learnings/t.md', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: 'default' }).run();
  expect(txt(await allSpaces({ id: 'nested' }))).not.toContain('RELIC-SECRET');
  expect(txt(await allSpaces({ id: 'retro-1' }))).not.toContain('RELIC-SECRET');
});

test('all-spaces id read: an old learning row into a private space project in the ghq root is refused', async () => {
  const ghq = path.join(root, 'ghq');
  const saved = process.env.GHQ_ROOT;
  process.env.GHQ_ROOT = ghq;
  try {
    fs.mkdirSync(path.join(ghq, 'github.com/relic/vaultrepo/ψ/memory'), { recursive: true });
    fs.writeFileSync(path.join(ghq, 'github.com/relic/vaultrepo/ψ/memory/notes.md'), 'RELIC-SECRET');
    learning('ghq-old', 'default', 'github.com/relic/vaultrepo/ψ/memory/notes.md');
    expect(txt(await allSpaces({ id: 'ghq-old' }))).not.toContain('RELIC-SECRET');
  } finally { if (saved === undefined) delete process.env.GHQ_ROOT; else process.env.GHQ_ROOT = saved; }
});
