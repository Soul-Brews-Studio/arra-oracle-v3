// A push sends every commit that waits. What they hold is judged by its text, also under another name and also when a later commit
// took it out again. `arra share` and `arra retire` push too, so they ask what a sync and a pull ask.
import { beforeAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod } from '@tests/_support/note-writers-kit.ts';
import { longText } from '@tests/_support/space-notes-kit.ts';
import { git, headFiles, makeRepo, makeVault, privateFiles, pushed, put, SECRET, textAt, vault } from './_kit.ts';

const { shareToVault } = await import('@/arra/vault.ts');
const { retire } = await import('@/arra/retire.ts');
const { writeConfig } = await import('@/arra/state.ts');
const { pullVault, syncVault } = await import('@/vault/handler.ts');
const PROJECT = 'github.com/acme/app', OTHER = `${PROJECT}/ψ/memory/learnings/a.md`;
let app: string, row: string, text: string, base: string;
const commit = (message: string) => { git(vault, 'add', '-A'); git(vault, 'commit', '-q', '-m', message); };
const DOORS: Array<[string, () => unknown]> = [
  ['sync', () => syncVault({ repoRoot: app })], ['pull', () => pullVault({ repoRoot: app })],
  ['share', () => shareToVault(dbMod.sqlite, { text: 'an open harbor', vault: 'org' })],
  ['retire', () => retire({ thing: 'old boat', successor: 'nothing', why: 'test', vault: 'org' })],
];

beforeAll(() => {
  makeVault();
  writeConfig({ version: 1, name: 'node', createdAt: '2026-12-01', vaults: [{ name: 'org', path: vault }] });
  app = makeRepo('app'); row = privateFiles(app, 'relic', longText)[0]!; text = textAt(app, row);
  base = git(vault, 'rev-parse', 'HEAD').trim();
});
beforeEach(() => { git(vault, 'reset', '-q', '--hard', base); });
const allRefuse = (doors = DOORS) => {
  const head = git(vault, 'rev-parse', 'HEAD');
  for (const [name, act] of doors) { expect(act, name).toThrow(/private space/); expect([name, git(vault, 'rev-parse', 'HEAD')]).toEqual([name, head]); }
  expect(pushed()).not.toMatch(SECRET);
};

test('the very text under another name', () => { put(vault, OTHER, text); commit('w'); allRefuse(); });

test('taken out again by the next commit: the tree is clean, the commit is not', () => {
  put(vault, OTHER, text); commit('w');
  fs.unlinkSync(path.join(vault, OTHER)); commit('out again');
  expect(headFiles()).not.toContain('a.md');
  allRefuse(DOORS.filter(([name]) => name !== 'pull')); // a pull pushes nothing
});

test('one commit with two versions of a file: the first version counts too', () => {
  put(vault, OTHER, text); commit('w'); put(vault, OTHER, 'open words now\n'); commit('w2');
  allRefuse(DOORS.filter(([name]) => name !== 'pull'));
});

test('open words, a picture and an empty file wait: everything is pushed', () => {
  put(vault, OTHER, 'open words that nobody hides\n'); fs.writeFileSync(path.join(vault, 'dot.png'), new Uint8Array([137, 80, 78, 71, 0, 255, 10, 32])); put(vault, 'empty.md', ''); commit('w');
  expect((DOORS[2]![1]() as { pushed: boolean }).pushed).toBe(true);
  expect(pushed()).toContain('open words that nobody hides');
  base = git(vault, 'rev-parse', 'HEAD').trim();
});

test('a file under the note\'s name with other words, already on the remote: share and retire refuse as sync does', () => {
  put(vault, `${PROJECT}/${row}`, 'harmless words, edited by hand\n'); commit('w3'); git(vault, 'push', '-q');
  base = git(vault, 'rev-parse', 'HEAD').trim();
  for (const [name, act] of DOORS) expect(act, name).toThrow(/private space/);
});
