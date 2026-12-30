// #3388: --clear-manifest belongs to purge-private; `vectors manifest-orphans --clear-manifest` is refused, not silently ignored.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-orphans-flag-')); // an empty data dir: never the real one
const saved = process.env.ORACLE_DATA_DIR;
process.env.ORACLE_DATA_DIR = dir;
afterAll(() => { if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved; fs.rmSync(dir, { recursive: true, force: true }); });

test('manifest-orphans --clear-manifest exits 1 and says the flag is purge-private only', async () => {
  const { vectorsCommand } = await import('@/cli/commands/vectors.ts');
  const error = console.error;
  const lines: string[] = [];
  console.error = (...a: unknown[]) => { lines.push(a.join(' ')); };
  try {
    expect(await vectorsCommand(['manifest-orphans', '--clear-manifest'])).toBe(1);
    expect(await vectorsCommand(['manifest-orphans', '--apply', '--clear-manifest'])).toBe(1);
  } finally { console.error = error; }
  expect(lines.filter((l) => l.includes('--clear-manifest is purge-private only'))).toHaveLength(2);
});
