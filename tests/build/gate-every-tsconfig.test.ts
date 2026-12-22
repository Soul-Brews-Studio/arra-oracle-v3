/** Every tsconfig of this repo is type checked by the full gate, and a new one that no check uses is named (#3481). */
import { expect, test } from 'bun:test';
import { join, resolve } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { typeChecks } from '../../scripts/gate-types.ts';

const ROOT = resolve(import.meta.dir, '../..');
const tracked = () => Bun.spawnSync(['git', 'ls-files', '-c', '-o', '--exclude-standard'], { cwd: ROOT, env: { ...process.env } }).stdout.toString().split('\n').filter(Boolean);

test('no tsconfig of this repo is left out', () => {
  const { run, left } = typeChecks(ROOT, tracked());
  expect(left).toEqual([]);
  const lines = run.map((check) => `${check.cwd}: tsc ${check.args.join(' ')}`);
  for (const project of ['workers/mcp', 'tools/maw-plugin-arra', 'packages/canvas-plugins', 'frontend/shared-ui']) expect(lines).toContain(`.: tsc --noEmit -p ${project}`);
});

test('a tsconfig that no check uses is named, beside the ones that are run', async () => {
  const root = tempDir('arra-gate-tsconfig-');
  const files = ['workers/mcp/tsconfig.json', 'workers/new/tsconfig.json', 'packages/new/tsconfig.lib.json'];
  for (const file of files) await Bun.write(join(root, file), '{}');
  const { run, left } = typeChecks(root, files);
  expect(run.map((check) => check.name)).toContain('tsc workers/mcp');
  expect(left).toEqual(['packages/new/tsconfig.lib.json', 'workers/new/tsconfig.json']);
});
