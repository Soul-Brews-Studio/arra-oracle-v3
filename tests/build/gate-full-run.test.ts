// The whole gate on a made-up repo, with a made-up tsc: what the result line says, and what makes it red (#3481).
import { expect, test } from 'bun:test';
import { chmodSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { typeChecks } from '../../scripts/gate-types.ts';

const ROOT = resolve(import.meta.dir, '../..');
const good = "import { expect, test } from 'bun:test'; test('ok', () => { expect(1).toBe(1); });\n";

async function madeUpRepo(files: Record<string, string>) {
  const root = tempDir('arra-gate-full-');
  const all = { '.gitignore': 'node_modules\n', 'tests/a/a.test.ts': good, 'cli/tsconfig.json': '{}', 'frontend/tsconfig.json': '{}', ...files };
  for (const [path, body] of Object.entries(all)) await Bun.write(join(root, path), body);
  mkdirSync(join(root, 'node_modules/.bin'), { recursive: true });
  mkdirSync(join(root, 'frontend/node_modules'), { recursive: true });
  // the made-up tsc fails where a folder says so
  await Bun.write(join(root, 'node_modules/.bin/tsc'), '#!/bin/sh\ncase "$*" in *cli*) test ! -f cli/type-error ;; *) test ! -f type-error ;; esac\n');
  chmodSync(join(root, 'node_modules/.bin/tsc'), 0o755);
  const git = (...args: string[]) => Bun.spawnSync(['git', '-c', 'user.name=x', '-c', 'user.email=x@x', ...args], { cwd: root, env: { ...process.env } });
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'made up');
  return { root, git };
}
const gate = (root: string) => {
  const run = Bun.spawnSync([process.execPath, join(ROOT, 'scripts/gate.ts'), '--root', root], { env: { ...process.env, FORCE_COLOR: '1' }, stdout: 'pipe', stderr: 'pipe' });
  return { code: run.exitCode, out: run.stdout.toString() + run.stderr.toString() };
};
const last = (out: string) => out.trim().split('\n').at(-1)!;

test('the type checks are those of `bun run build` and of the frontend build', async () => {
  const { run, missing } = typeChecks(ROOT), lines = run.map((check) => `${check.cwd}: tsc ${check.args.join(' ')}`);
  const { scripts } = await Bun.file(join(ROOT, 'package.json')).json() as { scripts: { build: string } };
  for (const command of scripts.build.split('&&')) expect(lines).toContain(`.: ${command.trim()}`);
  expect(missing ?? '', 'the packages of this checkout').toBe('');
  expect(lines).toContain('frontend: tsc --noEmit -p ./tsconfig.app.json');
});

test('a type error in cli/ is red; a tsconfig that no check uses is named; skips are counted', async () => {
  const skipping = `${good}test.skip('later', () => {});\n`;
  const { root, git } = await madeUpRepo({ 'tests/a/a.test.ts': skipping, 'workers/w/tsconfig.json': '{}', 'lib/tsconfig.build.json': '{}' });
  const fine = gate(root);
  expect(last(fine.out)).toBe('GATE_OK (1 skipped, NOT type checked: lib/tsconfig.build.json, workers/w/tsconfig.json)');
  expect(fine.code).toBe(0);
  await Bun.write(join(root, 'cli/type-error'), 'x'); git('add', '-A'); git('commit', '-q', '-m', 'broken');
  const broken = gate(root);
  expect(broken.out).toContain('RED   tsc cli');
  expect(last(broken.out)).toStartWith('GATE_RED 1 ');
}, 60_000);

test('red: a tracked test file that is not on disk, a run where nothing passed, and a .env before anything runs', async () => {
  const { root, git } = await madeUpRepo({ 'tests/b/b.test.ts': good });
  git('update-index', '--skip-worktree', 'tests/b/b.test.ts'); unlinkSync(join(root, 'tests/b/b.test.ts'));
  expect(gate(root).out).toContain('tracked, but not on disk: tests/b/b.test.ts');
  await Bun.write(join(root, '.env'), 'ORACLE_DB_PATH=/x\n');
  const withEnv = gate(root);
  expect(last(withEnv.out)).toStartWith('GATE_RED');
  expect(withEnv.out).not.toContain('tests/a/');
  const empty = await madeUpRepo({ 'tests/a/a.test.ts': "import { test } from 'bun:test'; test.skip('later', () => {});\n" });
  expect(gate(empty.root).out).toContain('no test passed');
}, 60_000);

test('--root on a folder of the repo is a part, never the gate', async () => {
  const { root } = await madeUpRepo({ 'cli/src/c.test.ts': good });
  const part = gate(join(root, 'cli'));
  expect(last(part.out)).toStartWith('PART_OK');
  expect(part.out).not.toContain('GATE_');
}, 60_000);
