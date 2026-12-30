// #3383: ownership is judged on the canonical file, not the spelling of file=.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import path from 'node:path';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, plant, setup, teardown } from './_read-owner-kit.ts';

beforeEach(setup);
afterEach(teardown);

const variants = (): string[] => [
  './ψ/memory/cedar.md',
  'ψ//memory/cedar.md',
  'ψ/./memory/cedar.md',
  'ψ/memory/../memory/cedar.md',
  'ψ/memory/CEDAR.md',
  path.join(ctx.repoRoot, 'ψ/memory/cedar.md'),
];

test('another tenant\'s file is refused under every spelling (named tenant)', async () => {
  plant('ψ/memory/cedar.md', 'CEDAR-SECRET', 'cedar');
  for (const v of variants()) {
    const res = await runWithTenant('maple', () => handleRead(ctx, { file: v }));
    expect(res.isError, v).toBe(true);
    expect(res.content[0].text, v).not.toContain('CEDAR-SECRET');
  }
});

test('refused under every spelling with no header (default)', async () => {
  plant('ψ/memory/cedar.md', 'CEDAR-SECRET', 'cedar');
  for (const v of variants()) {
    const res = await runWithTenant(undefined, () => handleRead(ctx, { file: v }));
    expect(res.isError, v).toBe(true);
    expect(res.content[0].text, v).not.toContain('CEDAR-SECRET');
  }
});

test('a private space\'s file is refused under every spelling in all-spaces mode', async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'cedar';
  plant('ψ/memory/cedar.md', 'CEDAR-SECRET', 'cedar');
  for (const v of variants()) {
    const res = await handleRead(ctx, { file: v });
    expect(res.isError, v).toBe(true);
    expect(res.content[0].text, v).not.toContain('CEDAR-SECRET');
  }
});
