// #3388: the directory a walk starts at answers to the same scope as everything below it.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { getAllMarkdownFiles } from '@/indexer/walk-markdown.ts';
import { vaultScope } from '@/indexer/vault-scope.ts';
import { linkRoot, restoreLinkEnv } from './kit.ts';

beforeEach(() => { delete process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT; });
afterEach(restoreLinkEnv);

for (const linked of ['repo/ψ/memory/learnings', 'repo/ψ/memory']) {
  test(`a walk from ψ/memory/learnings with ${linked} linked elsewhere stays in its vault and counts it`, () => {
    const k = linkRoot('scope-start-');
    k.put('other/ψ/memory/learnings/theirs.md');
    k.put('repo/ψ/inbox/mine.md');
    k.link(linked, linked.replace('repo', 'other'));
    const scope = vaultScope(k.at('repo'));
    expect(getAllMarkdownFiles(k.at('repo/ψ/memory/learnings'), scope)).toEqual([]);
    expect([...scope.skipped]).toEqual([k.at('repo/ψ/memory/learnings')]);
    expect(k.rel(getAllMarkdownFiles(k.at('repo/ψ/inbox'), scope))).toEqual(['repo/ψ/inbox/mine.md']);
  });
}

test('ORACLE_INDEX_FOLLOW_LINKS_OUT=1 walks it', () => {
  const k = linkRoot('scope-start-flag-');
  k.put('other/ψ/memory/learnings/theirs.md');
  k.link('repo/ψ/memory/learnings', 'other/ψ/memory/learnings');
  process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT = '1';
  expect(k.rel(getAllMarkdownFiles(k.at('repo/ψ/memory/learnings')))).toEqual(['repo/ψ/memory/learnings/theirs.md']);
});
