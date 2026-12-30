// #3388: a full collect asks the scope in every collector: memory, learn, inbox, outbox, crew and the security corpus.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { collectAllDocuments } from '@/indexer/collect-all.ts';
import { runScope } from '@/indexer/vault-scope.ts';
import type { IndexerConfig } from '@/types.ts';
import { linkRoot, restoreLinkEnv } from './kit.ts';

beforeEach(() => { delete process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT; delete process.env.ORACLE_PRIVATE_SPACES; });
afterEach(restoreLinkEnv);

const configOf = (repoRoot: string) => ({ repoRoot, dbPath: ':memory:', sourcePaths: {
  resonance: 'ψ/memory/resonance', learnings: 'ψ/memory/learnings', retrospectives: 'ψ/memory/retrospectives',
  distillations: 'ψ/memory/distillations', learn: 'ψ/learn', security_corpus: 'ψ/learn/security-corpus' } }) as IndexerConfig;

const DIRS = ['memory/learnings', 'memory/resonance', 'memory/retrospectives', 'memory/distillations', 'learn', 'inbox', 'outbox', 'crew'];

for (const dir of DIRS) {
  test(`ψ/${dir} linked elsewhere is counted once and gives no document`, () => {
    const k = linkRoot('scope-collect-');
    const own = dir === 'memory/learnings' ? 'root/ψ/memory/resonance/own.md' : 'root/ψ/memory/learnings/own.md';
    k.put(own, '# Own\n\nA note of this vault about caches and queues.\n');
    k.put('away/bob/memory/learnings/a.md', '# Away\n\nA note from elsewhere about birds and rivers.\n');
    k.put('away/bob/CLAUDE.md', '# Bob\n\nA page from elsewhere about bob and boats.\n');
    k.put('away/loose.md', '# Loose\n\nA loose page from elsewhere about stones.\n');
    k.link(`root/ψ/${dir}`, 'away');
    const config = configOf(k.at('root'));
    const sources = [...new Set(collectAllDocuments(config, new Set()).map((d) => d.source_file))];
    expect(sources).toEqual([own.slice('root/'.length)]);
    expect(runScope(config).skipped.size).toBeGreaterThan(0);
  });
}

test('a linked security corpus gives no document', () => {
  const k = linkRoot('scope-corpus-');
  k.put('root/ψ/memory/learnings/own.md', '# Own\n\nA note of this vault about caches and queues.\n');
  k.put('away/web/notes.txt', 'A plain text page from elsewhere about rivers and stones.\n');
  k.link('root/ψ/learn/security-corpus', 'away');
  const docs = collectAllDocuments(configOf(k.at('root')), new Set());
  expect([...new Set(docs.map((d) => d.source_file))]).toEqual(['ψ/memory/learnings/own.md']);
});

test('a note that is left out does not stand in for the same text in its own vault', () => {
  const k = linkRoot('scope-same-text-');
  const text = '# Same\n\nThe same words in one real place, reached by two names.\n';
  k.put('root/github.com/zed/z/ψ/memory/learnings/a.md', text);
  k.link('root/github.com/acme/a/ψ', 'root/github.com/zed/z/ψ');
  const docs = collectAllDocuments(configOf(k.at('root')), new Set());
  expect([...new Set(docs.map((d) => d.source_file))]).toEqual(['github.com/zed/z/ψ/memory/learnings/a.md']);
});
