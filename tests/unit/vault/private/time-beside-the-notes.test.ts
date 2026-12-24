// ψ/tenants/.private-since says since when the private spaces of ONE server have had folders of their own. A vault holds the notes of several
// servers, so it never carries that file: not out of a ψ, not into one, and a ψ that has nothing else of its own can still become a link.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { git, has, headFiles, makeRepo, makeVault, put, textAt, vault } from './_kit.ts';

const { pullVault, syncVault } = await import('@/vault/handler.ts'), { migrate } = await import('@/vault/migrate.ts');
const FILE = 'ψ/tenants/.private-since', HERE = '2026-12-01T10:00:00.000Z\n', THERE = '2026-01-01T10:00:00.000Z\n', home = path.join(vault, 'github.com/acme/app');
let app: string;
beforeAll(() => { makeVault(); app = makeRepo('app'); put(app, 'ψ/memory/learnings/2026-12-01_open.md', 'open words\n'); });

test('a sync leaves it here', () => {
  put(app, FILE, HERE);
  syncVault({ repoRoot: app });
  expect(headFiles()).toContain('2026-12-01_open.md');
  expect(headFiles()).not.toContain('.private-since');
});

test('a pull neither brings one nor writes over the one that is here, also when the vault once had its text', () => {
  put(home, FILE, HERE); git(vault, 'add', '-A', '-f'); git(vault, 'commit', '-q', '-m', 'one'); put(home, FILE, THERE); git(vault, 'add', '-A', '-f'); git(vault, 'commit', '-q', '-m', 'two'); git(vault, 'push', '-q');
  pullVault({ repoRoot: app });
  expect(textAt(app, FILE)).toBe(HERE);
  fs.unlinkSync(path.join(app, FILE));
  pullVault({ repoRoot: app });
  expect(has(app, FILE)).toBe(false);
});

test('it does not keep a ψ from becoming a link into the vault', () => {
  put(app, FILE, HERE);
  const { symlinked, notSymlinked } = migrate({ dryRun: false, symlink: true });
  expect([symlinked, notSymlinked ?? []]).toEqual([['github.com/acme/app'], []]);
  expect(fs.lstatSync(path.join(app, 'ψ')).isSymbolicLink()).toBe(true);
});
