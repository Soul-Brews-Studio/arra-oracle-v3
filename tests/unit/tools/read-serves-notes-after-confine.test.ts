// The guard against over-blocking: oracle_read still reads ψ notes in a data-dir repo root, indexed or not.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { handleRead } from '@/tools/read.ts';
import { ctx, plant, setup, teardown } from './_read-confine-kit.ts';

beforeEach(async () => {
  await setup();
  const data = process.env.ORACLE_DATA_DIR!;
  fs.mkdirSync(path.join(data, 'ψ/memory'), { recursive: true });
  (ctx as any).repoRoot = data;
});
afterEach(teardown);
const txt = (r: any) => r.content[0].text as string;

test('an indexed ψ note reads by file and by id; an unindexed one reads by file', async () => {
  plant('ψ/memory/a.md', 'NOTE A', 'default', 'a-1');
  fs.writeFileSync(path.join(ctx.repoRoot, 'ψ/memory/loose.md'), 'LOOSE');
  expect(JSON.parse(txt(await handleRead(ctx, { file: 'ψ/memory/a.md' }))).content).toBe('NOTE A');
  expect(JSON.parse(txt(await handleRead(ctx, { id: 'a-1' }))).content).toBe('NOTE A');
  expect(JSON.parse(txt(await handleRead(ctx, { file: 'ψ/memory/loose.md' }))).content).toBe('LOOSE');
});
