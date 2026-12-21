// #3353 (Nat 2026-12-21: "split memory, to not combo"): by default the indexer's walker reads a vault's OWN knowledge.
// A clone (ψ/learn/<org>/<repo>/origin) is not walked, and a symlink that leads out of the vault is not followed; a link
// that stays inside the vault is. ORACLE_INDEX_LEARN_CLONES=1 / ORACLE_INDEX_FOLLOW_LINKS_OUT=1 bring each back.
import { afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getAllMarkdownFiles } from '@/indexer/collectors.ts';

afterEach(() => { delete process.env.ORACLE_INDEX_LEARN_CLONES; delete process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT; });

function vault() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'walk-own-'));
  const put = (rel: string) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '# x'); };
  put('repo/ψ/learn/acme/lib/2026-12-01/1200_ARCH.md');
  put('repo/ψ/learn/acme/lib/origin/README.md');           // a copied clone
  put('other/docs/guide.md');                              // another repo, outside the vault
  put('repo/ψ/memory/learnings/a.md');
  fs.symlinkSync(path.join(root, 'other'), path.join(root, 'repo/ψ/learn/acme/app'));            // link out
  fs.symlinkSync(path.join(root, 'repo/ψ/memory'), path.join(root, 'repo/ψ/learn/acme/mem'));   // link inside
  return { root, learn: path.join(root, 'repo/ψ/learn') };
}
const rel = (root: string, files: string[]) => files.map((f) => path.relative(root, f)).sort();

test('default: own notes and links inside the vault; no clone, no link out', () => {
  const { root, learn } = vault();
  expect(rel(root, getAllMarkdownFiles(learn))).toEqual(['repo/ψ/learn/acme/lib/2026-12-01/1200_ARCH.md', 'repo/ψ/learn/acme/mem/learnings/a.md']);
});

test('ORACLE_INDEX_LEARN_CLONES=1 walks the clone again', () => {
  const { root, learn } = vault();
  process.env.ORACLE_INDEX_LEARN_CLONES = '1';
  expect(rel(root, getAllMarkdownFiles(learn))).toContain('repo/ψ/learn/acme/lib/origin/README.md');
  expect(rel(root, getAllMarkdownFiles(learn))).not.toContain('repo/ψ/learn/acme/app/docs/guide.md');
});

test('ORACLE_INDEX_FOLLOW_LINKS_OUT=1 follows a link out again', () => {
  const { root, learn } = vault();
  process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT = '1';
  expect(rel(root, getAllMarkdownFiles(learn))).toContain('repo/ψ/learn/acme/app/docs/guide.md');
});
