// #3388: a link between two places of the SAME vault is walked, and so is a
// vault whose whole ψ is one link (how a repo's ψ points at its copy in the vault). Neither needs a flag.
import { afterEach, expect, test } from 'bun:test';
import { getAllMarkdownFiles } from '@/indexer/walk-markdown.ts';
import { linkRoot, restoreLinkEnv } from './kit.ts';

afterEach(restoreLinkEnv);

test('a start directory that links to another place inside the vault is walked', () => {
  delete process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT;
  const k = linkRoot('walk-inside-');
  k.put('repo/ψ/archive/notes/a.md');
  k.link('repo/ψ/memory/learnings', 'repo/ψ/archive/notes');
  expect(k.rel(getAllMarkdownFiles(k.at('repo/ψ/memory/learnings')))).toEqual(['repo/ψ/memory/learnings/a.md']);
});

test('a vault whose whole ψ is a link is walked from every start directory', () => {
  delete process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT;
  const k = linkRoot('walk-psi-link-');
  k.put('store/github.com/acme/repo/ψ/memory/learnings/a.md');
  k.link('repo/ψ', 'store/github.com/acme/repo/ψ');
  expect(k.rel(getAllMarkdownFiles(k.at('repo/ψ/memory/learnings')))).toEqual(['repo/ψ/memory/learnings/a.md']);
});

test('a directory with no ψ above it is its own vault', () => {
  const k = linkRoot('walk-plain-');
  k.put('docs/a.md');
  expect(k.rel(getAllMarkdownFiles(k.at('docs')))).toEqual(['docs/a.md']);
});
