// #3383: a vault note read through its ghq spelling is ownership-checked on the FIRST read in a process, before any
// read has fallen through to the vault step (the vault root used to be loaded lazily there).
import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ctx, root, plant, setup, teardown } from './_read-owner-kit.ts';

let vaultDir = '';
mock.module('@/vault/handler.ts', () => ({ getVaultPsiRoot: () => ({ path: vaultDir }) }));
const savedG = process.env.GHQ_ROOT;
beforeEach(async () => {
  await setup();
  const ghq = path.join(root, 'ghq');
  vaultDir = path.join(ghq, 'github.com/o/vault');
  fs.mkdirSync(path.join(vaultDir, 'ψ/memory'), { recursive: true });
  process.env.GHQ_ROOT = ghq;
});
afterEach(() => { teardown(); if (savedG === undefined) delete process.env.GHQ_ROOT; else process.env.GHQ_ROOT = savedG; });

test('the first read through a vault note\'s ghq spelling is refused for another tenant\'s note (no header)', async () => {
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const { handleRead } = await import('@/tools/read.ts');
  // relic's note, indexed from the vault root: source_file is vault-relative.
  fs.writeFileSync(path.join(vaultDir, 'ψ/memory/relic.md'), 'RELIC-SECRET');
  const now = Date.now();
  const { dbMod } = await import('./_read-owner-kit.ts');
  dbMod.db.insert(dbMod.oracleDocuments).values({ id: 'r1', type: 'learning', sourceFile: 'ψ/memory/relic.md', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: 'cedar' }).run();
  const res = await runWithTenant(undefined, () => handleRead(ctx, { file: 'github.com/o/vault/ψ/memory/relic.md' }));
  const first = res.content[0].text;
  // and still refused after a read has gone through the vault step
  await runWithTenant(undefined, () => handleRead(ctx, { file: 'ψ/memory/nonexistent.md' }));
  const res2 = await runWithTenant(undefined, () => handleRead(ctx, { file: 'github.com/o/vault/ψ/memory/relic.md' }));
  expect(first).not.toContain('RELIC-SECRET');
  expect(res2.content[0].text).not.toContain('RELIC-SECRET');
});
