// A test that makes a temp dir removes it (rmSync in the same file). bundle-starts left a full server bundle per run:
// 642 dirs, about 40 GB, on M6 by 2026-12-22. The files that still leave dirs are listed in temp-dirs-known.ts.
import { expect, test } from 'bun:test';
import { Glob } from 'bun';
import { join } from 'node:path';
import { LEAVES_TEMP_DIRS } from './temp-dirs-known.ts';

const ROOT = join(import.meta.dir, '..', '..');

async function leavers(): Promise<string[]> {
  const out: string[] = [];
  for await (const f of new Glob('tests/**/*.{ts,tsx}').scan(ROOT)) {
    if (f.startsWith('tests/build/temp-dirs-')) continue; // this check and its list
    const text = await Bun.file(join(ROOT, f)).text();
    if (/mkdtemp/.test(text) && !/rmSync|rmdirSync/.test(text)) out.push(f);
  }
  return out.sort();
}

test('no new test leaves a temp dir behind', async () => {
  expect((await leavers()).filter((f) => !LEAVES_TEMP_DIRS.includes(f))).toEqual([]);
});

test('a file that now removes its temp dirs leaves the known list', async () => {
  const now = new Set(await leavers());
  expect(LEAVES_TEMP_DIRS.filter((f) => !now.has(f))).toEqual([]);
});

test('the bundle test removes its build and data dirs', async () => {
  const text = await Bun.file(join(ROOT, 'tests/build/bundle-starts.test.ts')).text();
  expect(text).toMatch(/finally[\s\S]*rmSync\(out[\s\S]*rmSync\(data/);
});
