/** A checkout without the frontend packages cannot type check the Studio: the gate says so and is not complete (#3481). */
import { expect, test } from 'bun:test';
import { join, resolve } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { typeChecks } from '../../scripts/gate-types.ts';

const ROOT = resolve(import.meta.dir, '../..');

test('missing frontend packages are said in words, and a full run with them missing is red', async () => {
  const root = tempDir('arra-gate-packages-');
  const files = {
    '.gitignore': 'node_modules\n', 'frontend/tsconfig.json': '{}',
    'tests/a/a.test.ts': "import { expect, test } from 'bun:test'; test('ok', () => { expect(1).toBe(1); });\n",
    'node_modules/.bin/tsc': '#!/bin/sh\nexit 0\n',
  };
  for (const [path, body] of Object.entries(files)) await Bun.write(join(root, path), body);
  Bun.spawnSync(['chmod', '755', join(root, 'node_modules/.bin/tsc')]);
  const git = (...args: string[]) => Bun.spawnSync(['git', '-c', 'user.name=x', '-c', 'user.email=x@x', ...args], { cwd: root });
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'made up');

  expect(typeChecks(root).missing).toContain('the frontend packages are missing');
  const run = Bun.spawnSync([process.execPath, join(ROOT, 'scripts/gate.ts'), '--root', root], { env: { ...process.env } });
  const out = run.stdout.toString() + run.stderr.toString();
  expect(out).toContain('RED   tsc frontend the frontend packages are missing');
  expect(out.trim().split('\n').at(-1)).toStartWith('GATE_RED 1 (0 skipped, NOT type checked: tsc frontend');
  expect(run.exitCode).toBe(1);
}, 60_000);
