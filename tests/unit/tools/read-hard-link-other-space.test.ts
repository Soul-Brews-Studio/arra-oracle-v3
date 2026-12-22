// #3388: a hard link to another space's indexed file is a free path to realpath: the read saw an unindexed file.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { sourceFileClaimedElsewhere } from '@/tools/read-owner.ts';
import { ctx, plant, setup, teardown } from './_read-owner-kit.ts';

beforeEach(setup);
afterEach(teardown);
const link = () => fs.linkSync(path.join(ctx.repoRoot, 'ψ/memory/cedar.md'), path.join(ctx.repoRoot, 'ψ/memory/innocent.md'));

test('a hard link to cedar\'s file is not readable by maple', async () => {
  plant('ψ/memory/cedar.md', 'CEDAR-SECRET', 'cedar');
  link();
  const res = await runWithTenant('maple', () => handleRead(ctx, { file: 'ψ/memory/innocent.md' }));
  expect(res.isError).toBe(true);
  expect(res.content[0].text).not.toContain('CEDAR-SECRET');
});

test('cedar still reads its own file through the link; an unlinked free file is readable', async () => {
  plant('ψ/memory/cedar.md', 'CEDAR-SECRET', 'cedar');
  link();
  plant('ψ/memory/free.md', 'FREE', null);
  expect((await runWithTenant('cedar', () => handleRead(ctx, { file: 'ψ/memory/innocent.md' }))).content[0].text).toContain('CEDAR-SECRET');
  expect((await runWithTenant('maple', () => handleRead(ctx, { file: 'ψ/memory/free.md' }))).content[0].text).toContain('FREE');
});

test('maple may not claim the hard link for a learning', async () => {
  const { sqlite } = (await import('@/db/index.ts'));
  plant('ψ/memory/cedar.md', 'CEDAR-SECRET', 'cedar');
  link();
  const real = fs.realpathSync(path.join(ctx.repoRoot, 'ψ/memory/innocent.md'));
  expect(sourceFileClaimedElsewhere(sqlite, 'ψ/memory/innocent.md', real, [ctx.repoRoot], 'maple')).toBe(true);
});
