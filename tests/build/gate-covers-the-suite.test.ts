/** The full gate (scripts/gate.ts) runs every test file of the repo except the skips it names, and says red when it should (#3481). */
import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Glob } from 'bun';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { groupFiles, KNOWN, SKIPS, skipOf } from '../../scripts/gate-core.ts';

const ROOT = resolve(import.meta.dir, '../..');
const LOOKS_LIKE_A_TEST = /(test|spec|e2e)\.[a-z]+$/;
const NOT_OURS = new Set(['node_modules', 'dist', 'fixtures', '.git']);
function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = dir === '.' ? entry.name : `${dir}/${entry.name}`;
    // `agents` at the root holds worktrees; a test file in a folder of that name anywhere else is ignored by git: red here
    if (entry.isDirectory()) return NOT_OURS.has(entry.name) || path === 'agents' || (entry.name.startsWith('.') && entry.name !== '.github') ? [] : walk(path);
    return LOOKS_LIKE_A_TEST.test(path) && /[._](test|spec|e2e)\./.test(path) ? [path] : [];
  });
}
const gate = (root: string, ...args: string[]) => {
  const run = Bun.spawnSync([process.execPath, join(ROOT, 'scripts/gate.ts'), ...args, '--root', root], { env: { ...process.env }, stdout: 'pipe', stderr: 'pipe' });
  return { code: run.exitCode, out: run.stdout.toString() + run.stderr.toString() };
};

test('every test file, found by reading the folders, is run or is a named skip', () => {
  const files = walk('.'), listed = new Set([...groupFiles(files).values()].flat());
  expect(files.length).toBeGreaterThan(2000);
  expect(files.filter((file) => !listed.has(file) && !skipOf(file))).toEqual([]);
  const { out } = gate(ROOT, '--list');
  for (const [group, members] of groupFiles(files)) expect(out).toContain(`run  ${group} (${members.length})`);
});

test('each skip matches a file and says why; the known failures are few', () => {
  const files = walk('.');
  for (const { path, why } of SKIPS) {
    expect({ path, matches: files.some((file) => file === path || new Glob(path).match(file)) }).toEqual({ path, matches: true });
    expect(why.length).toBeGreaterThan(10);
  }
  expect(KNOWN.length).toBeLessThanOrEqual(3); // repair one before adding one
});

test('no test is left out by a forgotten .only', async () => {
  const found: string[] = [];
  for (const file of walk('.')) if (/^\s*(test|it|describe)\.only\(/m.test(await Bun.file(join(ROOT, file)).text())) found.push(file);
  expect(found).toEqual([]);
});

test('a run on a made-up repo: green when all is well; red for a failure, a file that does not load, an empty file', async () => {
  const root = tempDir('arra-gate-repo-');
  Bun.spawnSync(['git', 'init', '-q', root]);
  Bun.spawnSync(['git', '-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '-q', '--allow-empty', '-m', 'made up'], { cwd: root });
  mkdirSync(join(root, 'tests/new'), { recursive: true });
  const write = (name: string, body: string) => Bun.write(join(root, 'tests/new', name), body);
  const good = "import { expect, test } from 'bun:test'; test('ok', () => { expect(1).toBe(1); });\n";
  await write('ไทย ก.test.ts', good);
  expect(gate(root, 'tests/new/')).toMatchObject({ code: 0, out: expect.stringMatching(/1 pass, 0 fail .*\nPART_OK \(0 skipped\)\n/) });
  for (const body of [good.replace('expect(1).toBe(1);', 'throw new Error("no");'), "import './not-there.ts';\n" + good, '\n', good.replace('expect(1).toBe(1);', ''), "console.log(' 3 pass\\n 0 fail'); process.exit(0);\n"]) {
    await write('bad.test.ts', body);
    expect(gate(root, 'tests/new/')).toMatchObject({ code: 1, out: expect.stringMatching(/\nPART_RED \d+ /) });
  }
  expect(gate(root, 'tests/other/').out).toContain('is not a group');
  await write('bad.test.ts', good);
  await Bun.write(join(root, '.env'), 'ORACLE_DB_PATH=/x\n');
  expect(gate(root, 'tests/new/').out).toContain('RED   checkout .env is here');
  expect(existsSync(join(root, 'tests/new'))).toBe(true);
}, 60_000);
