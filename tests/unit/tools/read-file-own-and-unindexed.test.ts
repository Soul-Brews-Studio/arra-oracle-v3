// #3383 guard: the owner, an unindexed file, and a file shared by two tenants stay readable.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, plant, setup, teardown } from './_read-owner-kit.ts';

beforeEach(setup);
afterEach(teardown);

test('owner, unindexed file and shared file read fine', async () => {
  plant('ψ/memory/own.md', 'OWN', 'cedar');
  plant('ψ/memory/free.md', 'FREE', null);
  plant('ψ/memory/shared.md', 'SHARED', 'cedar');
  plant('ψ/memory/shared.md', 'SHARED', 'maple');
  const own = await runWithTenant('cedar', () => handleRead(ctx, { file: 'ψ/memory/own.md' }));
  expect(own.content[0].text).toContain('OWN');
  const free = await runWithTenant('maple', () => handleRead(ctx, { file: 'ψ/memory/free.md' }));
  expect(free.content[0].text).toContain('FREE');
  const shared = await runWithTenant('maple', () => handleRead(ctx, { file: 'ψ/memory/shared.md' }));
  expect(shared.content[0].text).toContain('SHARED');
});
