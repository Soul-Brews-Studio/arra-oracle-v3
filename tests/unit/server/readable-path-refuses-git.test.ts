// A .git folder is never a note, even inside psi (a vault checkout's .git/config can hold a credential in a remote URL).
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { isReadablePath } from '@/server/readable-path.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const dir = fs.realpathSync(tempDir('arra-git-'));
const file = (rel: string) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'); return f; };

test.each(['ψ/.git/config', 'github.com/o/r/.git/config', 'ψ/memory/.git/HEAD'])('%s is refused, requested or indexed', (rel) => {
  expect(isReadablePath(file(rel), { roots: [dir], requested: rel, indexed: () => true })).toBe(false);
});

test('a symlink from psi into a .git folder is refused', () => {
  const target = file('repo/.git/config');
  fs.mkdirSync(path.join(dir, 'ψ/memory'), { recursive: true });
  fs.symlinkSync(target, path.join(dir, 'ψ/memory/looks-fine.md'));
  expect(isReadablePath(path.join(dir, 'ψ/memory/looks-fine.md'), { roots: [dir], requested: 'ψ/memory/looks-fine.md' })).toBe(false);
});

test('a note whose name merely contains git is readable', () => {
  expect(isReadablePath(file('ψ/memory/git-notes.md'), { roots: [dir], requested: 'ψ/memory/git-notes.md' })).toBe(true);
});
