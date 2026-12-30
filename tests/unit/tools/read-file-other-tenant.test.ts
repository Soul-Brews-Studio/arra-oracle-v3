// #3383: oracle_read file= returned a file only another tenant indexed.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, plant, setup, teardown } from './_read-owner-kit.ts';

beforeEach(setup);
afterEach(teardown);

test('file= of another tenant\'s indexed file is not found', async () => {
  plant('ψ/memory/cedar.md', 'CEDAR-SECRET', 'cedar');
  const res = await runWithTenant('maple', () => handleRead(ctx, { file: 'ψ/memory/cedar.md' }));
  expect(res.isError).toBe(true);
  expect(res.content[0].text).not.toContain('CEDAR-SECRET');
});

test('no tenant (default) cannot read it either', async () => {
  plant('ψ/memory/cedar.md', 'CEDAR-SECRET', 'cedar');
  const res = await runWithTenant(undefined, () => handleRead(ctx, { file: 'ψ/memory/cedar.md' }));
  expect(res.isError).toBe(true);
  expect(res.content[0].text).not.toContain('CEDAR-SECRET');
});
