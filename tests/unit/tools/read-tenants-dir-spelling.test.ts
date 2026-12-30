// #3383: the ψ/tenants/<id>/ guard compares the canonical path, not raw segments: case, dot and `..` spellings
// of another tenant's directory are refused, even for an unindexed file.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { tenantPathOwner } from '@/tools/read-owner.ts';
import { ctx, setup, teardown } from './_read-owner-kit.ts';

beforeEach(async () => {
  await setup();
  fs.mkdirSync(path.join(ctx.repoRoot, 'ψ/tenants/cedar'), { recursive: true });
  fs.writeFileSync(path.join(ctx.repoRoot, 'ψ/tenants/cedar/x.md'), 'CEDAR-T');
  fs.mkdirSync(path.join(ctx.repoRoot, 'ψ/tenants/maple'), { recursive: true });
  fs.writeFileSync(path.join(ctx.repoRoot, 'ψ/tenants/maple/x.md'), 'MAPLE-T');
});
afterEach(teardown);

test('tenantPathOwner resolves case, dot and dotdot spellings', () => {
  for (const p of ['ψ/tenants/cedar/x.md', 'ψ/TENANTS/Cedar/x.md', 'ψ/./tenants/cedar/x.md', 'ψ/memory/../tenants/cedar/x.md']) {
    expect(tenantPathOwner(p), p).toBe('cedar');
  }
});

test('another tenant\'s tenants dir is refused in every spelling', async () => {
  for (const f of ['ψ/tenants/cedar/x.md', 'ψ/TENANTS/cedar/x.md', 'ψ/./tenants/cedar/x.md', 'ψ/memory/../tenants/cedar/x.md']) {
    const res = await runWithTenant('maple', () => handleRead(ctx, { file: f }));
    expect(res.content[0].text, f).not.toContain('CEDAR-T');
  }
});

test('the tenant\'s own tenants dir still reads', async () => {
  const res = await runWithTenant('maple', () => handleRead(ctx, { file: 'ψ/tenants/maple/x.md' }));
  expect(res.content[0].text).toContain('MAPLE-T');
});
