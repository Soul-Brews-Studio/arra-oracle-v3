// `vault migrate --symlink` replaced the ψ with a link after a copy that leaves files out. It compares every file with the
// vault first, and moves the old folder aside instead of removing it.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { filesIn, git, makeRepo, makeVault, privateFiles, put, textAt, vault } from './_kit.ts';

const { migrate } = await import('@/vault/migrate.ts');
const { replaceWithLink } = await import('@/vault/replace-with-link.ts');
const NOTE = 'ψ/memory/learnings/2026-12-01_open.md';
const isLink = (repo: string) => fs.lstatSync(path.join(repo, 'ψ')).isSymbolicLink();
const reasons = { hidden: 'private', mail: 'inbox', links: 'link', nested: 'git' } as const;
const repos: Record<string, string> = {};

beforeAll(() => {
  makeVault();
  for (const name of ['plain', 'twin', ...Object.keys(reasons)]) { repos[name] = makeRepo(name); put(repos[name]!, NOTE, `open ${name}\n`); }
  privateFiles(repos.hidden!, 'relic');
  put(repos.hidden!, 'ψ/tenants/relic/.moved-files.jsonl', '{"from":"a","to":"b"}\n');
  put(repos.mail!, 'ψ/inbox/2026-12-01_letter.md', 'a letter nobody read\n');
  fs.symlinkSync('/nowhere/at/all', path.join(repos.links!, 'ψ/memory/origin'));
  put(repos.nested!, 'ψ/lab/.git/config', 'a repo in the ψ\n');
  put(repos.plain!, 'ψ/memory/.gitkeep', '');
  put(repos.plain!, 'ψ/memory/resonance/anchor.md', 'the anchor of plain\n');
  put(repos.twin!, 'ψ/memory/resonance/anchor.md', 'the anchor of twin\n'); // the vault has one place for both
});

test('the dry run names every repo that would stay as it is', () => {
  const before = filesIn(...Object.values(repos));
  const result = migrate({ dryRun: true, symlink: true });
  expect(result.notSymlinked?.map((line) => line.split(':')[0]).sort()).toEqual(expect.arrayContaining(Object.keys(reasons).map((name) => `github.com/acme/${name}`).sort()));
  expect(result.notSymlinked?.find((line) => line.includes('/hidden'))).toContain('6 file(s)');
  expect(filesIn(...Object.values(repos))).toEqual(before);
});

test('a repo with one file the vault lacks keeps its ψ whole; the others get the link and keep the old folder', () => {
  const before = filesIn(...Object.values(repos));
  const result = migrate({ dryRun: false, symlink: true });
  const after = filesIn(...Object.values(repos));
  for (const name of Object.keys(reasons)) {
    expect([name, isLink(repos[name]!)]).toEqual([name, false]);
    for (const [file, sha] of before) if (file.startsWith(repos[name]! + path.sep)) expect(after.get(file)).toBe(sha);
  }
  // the count and the sha256 of every file: nothing is gone, the replaced folders are beside the link
  const shas = [...after.values()];
  for (const sha of before.values()) expect(shas).toContain(sha);
  expect(shas.length).toBe(before.size + result.movedAside!.length); // one .gitignore for each folder moved aside
  // of the two anchors only one is in the vault, so only one ψ was replaced
  const replaced = ['plain', 'twin'].filter((name) => isLink(repos[name]!));
  expect(replaced.length).toBe(1);
  expect(textAt(vault, 'ψ/memory/resonance/anchor.md')).toBe(`the anchor of ${replaced[0]}\n`);
  expect(textAt(repos[replaced[0]!]!, NOTE)).toContain(`open ${replaced[0]}`);
  expect(git(repos[replaced[0]!]!, 'status', '--porcelain', '--', '.psi-before-vault*')).toBe('');
});

test('a file written while the folder is replaced puts the old ψ back', () => {
  const repo = makeRepo('late'), psi = path.join(repo, 'ψ');
  put(repo, NOTE, 'open late\n');
  let asked = 0;
  expect(replaceWithLink(psi, path.join(repo, 'target'), () => { asked += 1; return asked === 1; })).toEqual({ left: 1 });
  expect(isLink(repo)).toBe(false);
  expect(textAt(repo, NOTE)).toBe('open late\n');
});
