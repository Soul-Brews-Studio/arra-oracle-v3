// What a full collect of a root gives: id, source file and project per document.
import { collectAllDocuments } from '@/indexer/collect-all.ts';
import type { IndexerConfig } from '@/types.ts';

export function rowsOf(repoRoot: string): string[] {
  const config = { repoRoot, dbPath: ':memory:', sourcePaths: {
    resonance: 'ψ/memory/resonance', learnings: 'ψ/memory/learnings', retrospectives: 'ψ/memory/retrospectives',
    distillations: 'ψ/memory/distillations', learn: 'ψ/learn' } } as IndexerConfig;
  return collectAllDocuments(config, new Set()).map((d) => `${d.id} | ${d.source_file} | ${d.project ?? ''}`).sort();
}
