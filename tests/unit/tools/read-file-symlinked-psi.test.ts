// #3383: read by file= when ψ is a symlink out of the repo (`vault sync --symlink`): source_file is indexed under
// the lexical repo spelling, which is not a realpath form. Another tenant's file is still refused.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, dbMod, root, setup, teardown } from './_read-owner-kit.ts';

const savedG = process.env.GHQ_ROOT;
beforeEach(async () => {
  await setup();
  process.env.GHQ_ROOT = path.join(root, 'ghq');
  const vaultPsi = path.join(root, 'ghq/github.com/n/brain/ψ');
  fs.mkdirSync(path.join(vaultPsi, 'memory'), { recursive: true });
  fs.rmSync(path.join(ctx.repoRoot, 'ψ'), { recursive: true });
  fs.symlinkSync(vaultPsi, path.join(ctx.repoRoot, 'ψ'));
});
afterEach(() => { teardown(); if (savedG === undefined) delete process.env.GHQ_ROOT; else process.env.GHQ_ROOT = savedG; });

function plantLexical(name: string, text: string, tenant: string): void {
  fs.writeFileSync(path.join(ctx.repoRoot, 'ψ/memory', name), text);
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({ id: `d-${name}`, type: 'learning', sourceFile: `ψ/memory/${name}`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: tenant }).run();
}

test('another tenant\'s file behind a symlinked ψ is refused, plain and variant spelling', async () => {
  plantLexical('cedar.md', 'CEDAR-SECRET', 'cedar');
  for (const f of ['ψ/memory/cedar.md', 'ψ//memory/cedar.md', './ψ/memory/cedar.md']) {
    const res = await runWithTenant('maple', () => handleRead(ctx, { file: f }));
    expect(res.isError, f).toBe(true);
    expect(res.content[0].text, f).not.toContain('CEDAR-SECRET');
  }
});
