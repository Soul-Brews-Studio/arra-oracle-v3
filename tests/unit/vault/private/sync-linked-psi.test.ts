// The ψ of a repo is a link into the vault (`vault migrate --symlink`): what a sync leaves out of the copy lies in the vault
// itself, and it is the only copy. A sync never removes it, and refuses before it writes anything while git would take it.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { filesIn, git, has, makeRepo, makeVault, movedAway, privateFiles, projectDir, pushed, put, SECRET, textAt, vault } from './_kit.ts';

const { syncVault } = await import('@/vault/handler.ts');
const home = path.join(vault, 'github.com/acme/linked');
const linked = projectDir('linked');
let files: string[];

beforeAll(() => {
  makeVault();
  makeRepo('linked');
  fs.rmSync(path.join(linked, 'ψ'), { recursive: true });
  put(home, 'ψ/memory/learnings/2026-12-01_open.md', 'an open note\n');
  put(home, 'ψ/memory/resonance/anchor.md', 'an open anchor\n');
  fs.symlinkSync(path.join(home, 'ψ'), path.join(linked, 'ψ'));
  git(vault, 'add', '.'); git(vault, 'commit', '-q', '-m', 'open notes'); git(vault, 'push', '-q');
  files = [...privateFiles(linked, 'relic'), ...privateFiles(linked, 'cove')];
});

test.each([true, false])('with old private files in the shared folder it refuses and changes no file (dryRun %p)', (dryRun) => {
  put(linked, 'ψ/memory/learnings/2026-12-03_new.md', 'one more\n');
  const before = filesIn(vault), head = git(vault, 'rev-parse', 'HEAD');
  expect(() => syncVault({ repoRoot: linked, dryRun })).toThrow('4 file(s) of a private space');
  expect(filesIn(vault)).toEqual(before);
  expect(git(vault, 'rev-parse', 'HEAD')).toBe(head);
  expect(git(vault, 'diff', '--cached', '--name-only')).toBe('');
});

test('with the private files in their own folders it syncs, and each of them is still there', () => {
  const now = files.map((file) => (file.startsWith('ψ/tenants/') ? file : movedAway(linked, /relic/.test(file) ? 'relic' : 'cove', file)));
  const texts = now.map((file) => textAt(linked, file));
  const result = syncVault({ repoRoot: linked });
  expect(result).toMatchObject({ dryRun: false, deleted: 0 });
  expect(now.map((file) => textAt(linked, file))).toEqual(texts);
  expect(has(home, 'ψ/memory/resonance/anchor.md')).toBe(true);
  expect(pushed()).toContain('one more');
  expect(pushed()).not.toMatch(SECRET);
});

test('a folder in the ψ that is a link into the vault loses nothing either', () => {
  const half = makeRepo('half'), there = path.join(vault, 'github.com/acme/half');
  put(there, 'ψ/memory/learnings/2026-12-01_half.md', 'half\n');
  git(vault, 'add', '.'); git(vault, 'commit', '-q', '-m', 'half'); git(vault, 'push', '-q');
  fs.rmSync(path.join(half, 'ψ/memory'), { recursive: true });
  fs.symlinkSync(path.join(there, 'ψ/memory'), path.join(half, 'ψ/memory'));
  expect(syncVault({ repoRoot: half })).toMatchObject({ deleted: 0 });
  expect(textAt(half, 'ψ/memory/learnings/2026-12-01_half.md')).toBe('half\n');
});
