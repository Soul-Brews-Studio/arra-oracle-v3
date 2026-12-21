/**
 * The collection step of OracleIndexer.index(): every source type, in the order the dedupe depends on.
 * Moved out of index.ts unchanged.
 */

import type { OracleDocument, IndexerConfig } from '../types.ts';
import { parseResonanceFile, parseLearningFile, parseRetroFile, parseDistillationFile } from './parser.ts';
import { collectDocuments, collectPsiLearn, collectSecurityCorpus } from './collectors.ts';
import { collectPsiInbox } from './collect-inbox.ts';
import { collectVaultExtraDocuments } from './collect-vault-extras.ts';
import { dropDuplicateIdsLogged } from './duplicate-ids.ts';

/** Collect documents from all source types. `seenContentHashes` is shared so the first collector to claim a hash wins. */
export function collectAllDocuments(config: IndexerConfig, seenContentHashes: Set<string>): OracleDocument[] {
  const shared = { config, seenContentHashes };
  // One winner per id in a run: the first in this (sorted) order; see duplicate-ids.ts.
  return dropDuplicateIdsLogged([
    ...collectDocuments({ ...shared, subdir: 'resonance', parseFn: parseResonanceFile, label: 'resonance' }),
    ...collectDocuments({ ...shared, subdir: 'learnings', parseFn: parseLearningFile, label: 'learning' }),
    ...collectDocuments({ ...shared, subdir: 'retrospectives', parseFn: parseRetroFile, label: 'retrospective' }),
    ...collectDocuments({ ...shared, subdir: 'distillations', parseFn: parseDistillationFile, label: 'distillation' }),
    ...collectPsiLearn(shared),
    ...collectPsiInbox(shared),
    // Last of the markdown collectors on purpose: it is the catch-all for ψ/outbox and the
    // non-memory crew trees, so every more specific parser gets first claim on a content
    // hash before this one sees it.
    ...collectVaultExtraDocuments(shared),
    ...collectSecurityCorpus(shared),
  ]);
}
