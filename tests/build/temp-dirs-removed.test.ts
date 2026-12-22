// A test that makes a temp dir removes it. bundle-starts left a full server bundle per run: 642 dirs, about 40 GB, on
// M6 by 2026-12-22; the other tests left 326 dirs (154 MB) per run of the suite. The way to do it is tempDir
// (tests/_support/temp-dir.ts): the dir goes when the test file ends, also when a test fails.
import { expect, test } from 'bun:test';
import { Glob } from 'bun';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { LEAVES_TEMP_DIRS, RAW_MKDTEMP_FILES } from './temp-dirs-known.ts';

const ROOT = join(import.meta.dir, '..', '..');
const HELPER = 'tests/_support/temp-dir.ts';
const CALLS_MKDTEMP = /mkdtemp(Sync)?\s*\(/; // a call, not the word in a comment

async function files(): Promise<Array<{ file: string; text: string }>> {
  const out: Array<{ file: string; text: string }> = [];
  for await (const file of new Glob('tests/**/*.{ts,tsx}').scan(ROOT)) {
    if (file.startsWith('tests/build/temp-dirs-') || file === HELPER) continue; // this check, its list, the helper
    out.push({ file, text: await Bun.file(join(ROOT, file)).text() });
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}
const raw = async () => (await files()).filter(({ text }) => CALLS_MKDTEMP.test(text));
const leavers = async () => (await raw()).filter(({ text }) => !/rmSync|rmdirSync/.test(text)).map(({ file }) => file);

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

// The text check above cannot tell whether a hand-written rmSync is reached, or covers every dir. tempDir can, so new
// tests use it: more files calling mkdtemp themselves than RAW_MKDTEMP_FILES is a new one. Lower the number when a file
// moves to tempDir.
test('a new test takes its temp dir from tempDir, not from mkdtemp', async () => {
  const count = (await raw()).length;
  expect(count, 'a test file calls mkdtemp itself: use tempDir from tests/_support/temp-dir.ts').toBeLessThanOrEqual(RAW_MKDTEMP_FILES);
});

// bun test does not run process 'exit' listeners that a test file adds: plugin-split-gate/fixture.ts removed its dirs
// there and left 37 per run (15k on one machine).
test('no test removes its dirs in a process exit listener', async () => {
  const onExit = /process\.(on|once)\(\s*['"]exit['"][^]{0,400}?(rmSync|rmdirSync)/;
  expect((await files()).filter(({ text }) => onExit.test(text)).map(({ file }) => file)).toEqual([]);
});

test('the removal is wired: bunfig.toml preloads tests/preload-temp-dirs.ts', async () => {
  const bunfig = await Bun.file(join(ROOT, 'bunfig.toml')).text();
  expect(bunfig).toMatch(/^preload = \[[^\]]*"\.\/tests\/preload-temp-dirs\.ts"/m);
});

// The real thing, in a child bun test: dirs made at file load, in a hook and in a test are gone after the file, the
// file's own afterAll still saw them, and a failing test changes nothing.
for (const fail of ['0', '1']) {
  test(`tempDir dirs are gone after the file${fail === '1' ? ', also when a test fails' : ''}`, async () => {
    const child = Bun.spawn(['bun', 'test', '--isolate', './tests/fixtures/temp-dir/leaves-nothing.fixture.ts'], {
      cwd: ROOT, env: { ...process.env, TEMP_DIR_FIXTURE_FAIL: fail }, stdout: 'pipe', stderr: 'pipe',
    });
    const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    const text = out + err;
    const dirs = [...text.matchAll(/^TEMP_DIR (.+)$/gm)].map((m) => m[1]);
    expect(dirs).toHaveLength(4);
    expect(text).toContain('STILL_THERE true');
    expect(code).toBe(fail === '1' ? 1 : 0);
    expect(dirs.filter((dir) => existsSync(dir))).toEqual([]);
  }, 30_000);
}
