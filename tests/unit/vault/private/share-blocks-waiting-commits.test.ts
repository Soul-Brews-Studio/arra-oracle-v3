// `arra share` and `arra retire` commit one file and push. A push takes every waiting commit along, and a plain `git commit`
// everything somebody staged: neither may carry a private space's file.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod } from '@tests/_support/note-writers-kit.ts';
import { filesIn, git, makeVault, makeRepo, privateFiles, pushed, put, SECRET, textAt, vault } from './_kit.ts';

const { shareToVault } = await import('@/arra/vault.ts');
const { retire } = await import('@/arra/retire.ts');
const { writeConfig } = await import('@/arra/state.ts');
let app: string, file: string;
const at = () => path.join('github.com/acme/app', file);
const share = (text: string) => shareToVault(dbMod.sqlite, { text, vault: 'org' });
const cease = (thing: string) => retire({ thing, successor: 'nothing', why: 'test', vault: 'org' });

beforeAll(() => {
  makeVault();
  writeConfig({ version: 1, name: 'node', createdAt: '2026-12-01', vaults: [{ name: 'org', path: vault }] });
  app = makeRepo('app');
  file = privateFiles(app, 'relic')[0]!;
});

test('a private file in the working tree, staged or not: both are blocked before they write, as a sync is', () => {
  put(vault, at(), textAt(app, file));
  git(vault, 'add', '--', at());
  const before = filesIn(vault);
  for (const act of [() => share('an open lantern'), () => cease('old lamp')]) expect(act).toThrow(/holds 1 file\(s\) of a private space: nothing was/);
  expect(filesIn(vault)).toEqual(before);
  expect(pushed()).not.toMatch(SECRET);
  expect(git(vault, 'diff', '--cached', '--name-only')).toMatch(SECRET); // still staged, as it was
});

test('a private file in a commit that waits: both are blocked before they write', () => {
  git(vault, 'commit', '-q', '-m', 'waits');
  fs.unlinkSync(path.join(vault, at())); // gone from the tree, not from the commit
  const before = filesIn(vault), head = git(vault, 'rev-parse', 'HEAD');
  for (const act of [() => share('an open harbor'), () => cease('old boat')]) {
    expect(act).toThrow(/never pushed.*private space[\s\S]*git history/);
    expect(filesIn(vault)).toEqual(before);
    expect(git(vault, 'rev-parse', 'HEAD')).toBe(head);
  }
  expect(pushed()).not.toMatch(SECRET);
});
