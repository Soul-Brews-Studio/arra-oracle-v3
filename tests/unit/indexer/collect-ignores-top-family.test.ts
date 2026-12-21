// #3353 phase 2c: a full collect never reaches a top-level ψ/family/<oracle>/ψ/memory/learnings/a.md. No collector walks
// ψ/family, so this pins that no document comes from it.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { collectAllDocuments } from '@/indexer/collect-all.ts';
import type { IndexerConfig } from '@/types.ts';

test('no document comes from ψ/family', () => {
  delete process.env.ORACLE_INDEX_FAMILY;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-family-'));
  const put = (rel: string, body: string) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  put('ψ/memory/learnings/own.md', '# Own\n\nA note of this vault about caches.\n');
  put('ψ/family/other-oracle/ψ/memory/learnings/a.md', '# Theirs\n\nA copy from another oracle about birds.\n');
  const config = { repoRoot: root, dbPath: ':memory:', chromaPath: '', sourcePaths: {
    resonance: 'ψ/memory/resonance', learnings: 'ψ/memory/learnings', retrospectives: 'ψ/memory/retrospectives',
    distillations: 'ψ/memory/distillations', learn: 'ψ/learn' } } as IndexerConfig;
  const docs = collectAllDocuments(config, new Set());
  expect(docs.length).toBeGreaterThan(0);
  expect(docs.filter((d) => d.source_file.includes('family'))).toEqual([]);
});
