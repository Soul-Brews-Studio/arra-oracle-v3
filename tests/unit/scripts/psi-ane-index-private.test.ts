// scripts/psi-ane-index.ts makes a database that knows no spaces and sends every text to an embedder: not where a space is private.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = tempDir('arra-psi-ane-');
const run = (repo: string, env: Record<string, string>) => {
  // port 1 answers nobody: a run that gets as far as the embedder stops there with code 2
  const done = Bun.spawnSync([process.execPath, 'scripts/psi-ane-index.ts', repo, '--ane', 'http://127.0.0.1:1', '--data-dir', path.join(root, 'data')], {
    cwd: path.resolve(import.meta.dir, '../../..'), env: { HOME: root, PATH: '/usr/bin:/bin', NODE_ENV: 'test', TMPDIR: os.tmpdir(), ...env },
  });
  return { code: done.exitCode, out: done.stdout.toString() + done.stderr.toString() };
};
const repoWith = (name: string, rel: string, text: string) => {
  const file = path.join(root, name, 'ψ', rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return path.join(root, name);
};

test('private spaces named: nothing is read', () => {
  const { code, out } = run(repoWith('open', 'memory/learnings/a.md', 'an open pier\n'), { ORACLE_PRIVATE_SPACES: 'relic' });
  expect([code, out.includes('private spaces'), out.includes('1 SCAN')]).toEqual([1, true, false]);
});

test('a private folder in the ψ that the setting does not name: nothing is read', () => {
  const { code, out } = run(repoWith('marked', 'tenants/relic/.gitignore', '*\n'), {});
  expect([code, out.includes('1 SCAN')]).toEqual([1, false]);
});

test('no private space: it goes on as before', () => {
  expect(run(path.join(root, 'open'), {})).toMatchObject({ code: 2, out: expect.stringContaining('1 SCAN') });
});
