/** #3114 item 3: the markdown walker never descends into node_modules or .git, even through a symlink.
 *  The first two tests opt back in to clones and links out (#3353 leaves them out by default: walk-own-knowledge.test.ts). */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getAllMarkdownFiles } from '@/indexer/collectors.ts';

const saved = { clones: process.env.ORACLE_INDEX_LEARN_CLONES, links: process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT };
beforeAll(() => { process.env.ORACLE_INDEX_LEARN_CLONES = '1'; process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT = '1'; });
afterAll(() => {
  if (saved.clones === undefined) delete process.env.ORACLE_INDEX_LEARN_CLONES; else process.env.ORACLE_INDEX_LEARN_CLONES = saved.clones;
  if (saved.links === undefined) delete process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT; else process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT = saved.links;
});

test('skips node_modules and .git, keeps real notes (also via an origin symlink)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'walk-'));
  const repo = path.join(root, 'repo');
  for (const f of ['README.md', 'docs/guide.md', 'node_modules/pkg/README.md', '.git/info.md']) {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    fs.writeFileSync(path.join(repo, f), '# x');
  }
  const learn = path.join(root, 'learn', 'o', 'r');
  fs.mkdirSync(learn, { recursive: true });
  fs.writeFileSync(path.join(learn, 'notes.md'), '# n');
  fs.symlinkSync(repo, path.join(learn, 'origin'));
  const got = getAllMarkdownFiles(path.join(root, 'learn')).map((f) => path.relative(root, f)).sort();
  expect(got).toEqual(['learn/o/r/notes.md', 'learn/o/r/origin/README.md', 'learn/o/r/origin/docs/guide.md']);
});

test('a vault that links to its own repo does not loop (each real dir walked once)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'walk-loop-'));
  const repo = path.join(root, 'pulse-oracle');
  const learn = path.join(repo, 'ψ', 'learn', 'laris-co', 'pulse-oracle');
  fs.mkdirSync(learn, { recursive: true });
  fs.writeFileSync(path.join(repo, 'README.md'), '# r');
  fs.writeFileSync(path.join(learn, 'notes.md'), '# n');
  fs.symlinkSync(repo, path.join(learn, 'origin')); // origin -> the repo itself
  const got = getAllMarkdownFiles(path.join(repo, 'ψ', 'learn')).map((f) => path.basename(f)).sort();
  expect(got).toEqual(['README.md', 'notes.md']);
});

test('a symlink that points at itself is skipped, not fatal (ELOOP)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'walk-eloop-'));
  fs.writeFileSync(path.join(root, 'note.md'), '# n');
  fs.symlinkSync(path.join(root, 'self'), path.join(root, 'self')); // self -> self
  expect(getAllMarkdownFiles(root).map((f) => path.basename(f))).toEqual(['note.md']);
});
