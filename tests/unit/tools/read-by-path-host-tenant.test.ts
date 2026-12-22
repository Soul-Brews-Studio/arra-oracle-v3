// #3388: a tenant id of `github.com` (or a repo-name segment) matched every project in a read by path.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, plant, setup, teardown } from './_read-owner-kit.ts';

const savedGhq = process.env.GHQ_ROOT;
beforeEach(async () => {
  await setup();
  const dir = path.join(ctx.repoRoot, '..', 'ghq', 'github.com/acme/oracle/ψ/memory');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'note.md'), 'ACME-NOTE');
  process.env.GHQ_ROOT = path.join(ctx.repoRoot, '..', 'ghq');
});
afterEach(() => { teardown(); if (savedGhq === undefined) delete process.env.GHQ_ROOT; else process.env.GHQ_ROOT = savedGhq; });
const SRC = 'github.com/acme/oracle/ψ/memory/note.md';

test('tenant github.com cannot read a github.com project by path', async () => {
  const res = await runWithTenant('github.com', () => handleRead(ctx, { file: SRC }));
  expect(res.isError).toBe(true);
  expect(res.content[0].text).not.toContain('ACME-NOTE');
});

test('a tenant named like the repo is not the owner', async () => {
  const res = await runWithTenant('oracle', () => handleRead(ctx, { file: SRC }));
  expect(res.isError).toBe(true);
  expect(res.content[0].text).not.toContain('ACME-NOTE');
});

test('the owner reads it', async () => {
  const res = await runWithTenant('acme', () => handleRead(ctx, { file: SRC }));
  expect(res.content[0].text).toContain('ACME-NOTE');
});
