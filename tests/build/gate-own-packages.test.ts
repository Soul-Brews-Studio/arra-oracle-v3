/** The gate names the copy of the repo's own packages it tested, and is red when that is another checkout's (#3481). */
import { expect, test } from 'bun:test';
import { mkdirSync, realpathSync, symlinkSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { ownPackages } from '../../scripts/gate-packages.ts';

const ROOT = resolve(import.meta.dir, '../..');
const good = "import { expect, test } from 'bun:test'; test('ok', () => { expect(1).toBe(1); });\n";

async function checkout(name: string) {
  const root = tempDir(`arra-gate-${name}-`);
  const files = {
    '.gitignore': 'node_modules\n', 'tests/a/a.test.ts': good, 'frontend/src/b.test.ts': good,
    'package.json': JSON.stringify({ workspaces: ['frontend', 'frontend/ui'] }),
    'frontend/package.json': JSON.stringify({ name: 'studio', dependencies: { '@made-up/ui': 'workspace:*' } }),
    'frontend/ui/package.json': JSON.stringify({ name: '@made-up/ui' }),
  };
  for (const [path, body] of Object.entries(files)) await Bun.write(join(root, path), body);
  await Bun.write(join(root, 'node_modules/.bin/tsc'), '#!/bin/sh\nexit 0\n');
  Bun.spawnSync(['chmod', '755', join(root, 'node_modules/.bin/tsc')]);
  mkdirSync(join(root, 'node_modules/@made-up'));
  const git = (...args: string[]) => Bun.spawnSync(['git', '-c', 'user.name=x', '-c', 'user.email=x@x', ...args], { cwd: root }).stdout.toString().trim();
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', name);
  return { root, git, link: join(root, 'node_modules/@made-up/ui') };
}
const gate = (root: string, ...groups: string[]) => {
  const run = Bun.spawnSync([process.execPath, join(ROOT, 'scripts/gate.ts'), ...groups, '--root', root], { env: { ...process.env } });
  return { code: run.exitCode, out: run.stdout.toString() + run.stderr.toString() };
};

test('own copy: named with its commit; another checkout\'s copy with the same files, or none: red', async () => {
  const mine = await checkout('mine'), other = await checkout('other');
  symlinkSync(join(mine.root, 'frontend/ui'), mine.link);
  const fine = gate(mine.root);
  expect(fine.out).toContain(`tested with @made-up/ui from frontend/ui (last changed in ${mine.git('log', '-1', '--format=%h')})\n`);
  expect(fine.out.trim().split('\n').at(-1)).toStartWith('GATE_OK');
  expect(fine.code).toBe(0);

  unlinkSync(mine.link); symlinkSync(join(other.root, 'frontend/ui'), mine.link);
  const foreign = gate(mine.root);
  const named = `tested with @made-up/ui from ${realpathSync(join(other.root, 'frontend/ui'))} (last changed in ${other.git('log', '-1', '--format=%h')}), NOT with frontend/ui of this checkout`;
  expect(foreign.out).toContain(`RED   frontend ${named}`);
  expect(foreign.out).toContain(`\n${named}\n`);
  expect(foreign.out.trim().split('\n').at(-1)).toStartWith('GATE_RED 1 ');
  expect(foreign.code).toBe(1);
  expect(gate(mine.root, 'frontend/src/').code, 'a part with the Studio').toBe(1);
  expect(gate(mine.root, 'tests/a/').code, 'a part that does not use it').toBe(0);

  unlinkSync(mine.link);
  const none = gate(mine.root);
  expect(none.out).toContain('RED   frontend NOT tested with @made-up/ui: it is not installed');
  expect(none.code).toBe(1);
}, 60_000);

test('the copy nearest to the part that uses it counts, in every kind of dependency, also for a workspace named by a pattern', async () => {
  const mine = await checkout('near'), other = await checkout('far');
  symlinkSync(join(mine.root, 'frontend/ui'), mine.link); // the root has the own copy, the user of it another one
  mkdirSync(join(mine.root, 'frontend/node_modules/@made-up'), { recursive: true });
  symlinkSync(join(other.root, 'frontend/ui'), join(mine.root, 'frontend/node_modules/@made-up/ui'));
  await Bun.write(join(mine.root, 'package.json'), JSON.stringify({ workspaces: ['front*', 'frontend/u*'] }));
  for (const list of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    await Bun.write(join(mine.root, 'frontend/package.json'), JSON.stringify({ name: 'studio', [list]: { '@made-up/ui': 'workspace:*' } }));
    expect(ownPackages(mine.root), list).toEqual([{
      name: '@made-up/ui', user: 'frontend', own: 'frontend/ui', loaded: realpathSync(join(other.root, 'frontend/ui')), ok: false,
    }]);
  }
});

test('the Studio\'s shared-ui is one of the packages the gate looks at', () => {
  expect(ownPackages(ROOT).map(({ name, user, own }) => `${user}: ${name} = ${own}`)).toContain('frontend: @ui-oracle/shared-ui = frontend/shared-ui');
});
