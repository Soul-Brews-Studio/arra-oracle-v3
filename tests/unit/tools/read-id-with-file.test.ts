// #3383: an id's own row decides which file is read; file= can never override it.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, plant, setup, teardown } from './_read-owner-kit.ts';

beforeEach(setup);
afterEach(teardown);

test('own id + another tenant\'s file= is refused', async () => {
  plant('ψ/memory/cedar.md', 'CEDAR-SECRET', 'cedar');
  plant('ψ/memory/maple.md', 'MAPLE-OWN', 'maple', 'maple-1');
  const res = await runWithTenant('maple', () => handleRead(ctx, { id: 'maple-1', file: 'ψ/memory/cedar.md' }));
  expect(res.isError).toBe(true);
  expect(res.content[0].text).not.toContain('CEDAR-SECRET');
});

test('own id + the same file spelled differently still reads the row\'s file', async () => {
  plant('ψ/memory/maple.md', 'MAPLE-OWN', 'maple', 'maple-1');
  const res = await runWithTenant('maple', () => handleRead(ctx, { id: 'maple-1', file: './ψ/memory/maple.md' }));
  expect(res.isError).toBeFalsy();
  expect(res.content[0].text).toContain('MAPLE-OWN');
});

test('own id alone and own file alone keep working', async () => {
  plant('ψ/memory/maple.md', 'MAPLE-OWN', 'maple', 'maple-1');
  const a = await runWithTenant('maple', () => handleRead(ctx, { id: 'maple-1' }));
  const b = await runWithTenant('maple', () => handleRead(ctx, { file: 'ψ/memory/maple.md' }));
  expect(a.content[0].text).toContain('MAPLE-OWN');
  expect(b.content[0].text).toContain('MAPLE-OWN');
});
