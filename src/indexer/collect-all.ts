/**
 * The collection step of OracleIndexer.index(): every source type, in the order the dedupe depends on.
 * Moved out of index.ts unchanged.
 */

import path from 'path';
import type { OracleDocument, IndexerConfig } from '../types.ts';
import { parseResonanceFile, parseLearningFile, parseRetroFile, parseDistillationFile } from './parser.ts';
import { collectDocuments, collectPsiLearn, collectSecurityCorpus } from './collectors.ts';
import { collectPsiInbox } from './collect-inbox.ts';
import { collectVaultExtraDocuments } from './collect-vault-extras.ts';
import { dropDuplicateIdsLogged } from './duplicate-ids.ts';
import { documentsOfProjects } from './discovery.ts';
import { logSkipped } from './vault-scope.ts';

/** Collect documents from all source types. `seenContentHashes` is shared so the first collector to claim a hash wins. */
export function collectAllDocuments(config: IndexerConfig, seenContentHashes: Set<string>): OracleDocument[] {
  const shared = { config, seenContentHashes };
  // A run for a space's own projects (#3388): the collectors skip the root's own ψ and every other project; the vault extras and
  // the security corpus are root-only, so they are not read at all. The last filter is by source path, whatever a collector did.
  const own = config.onlyProjects;
  // One winner per id in a run: the first in this (sorted) order; see duplicate-ids.ts.
  const documents = dropDuplicateIdsLogged([
    ...collectDocuments({ ...shared, subdir: 'resonance', parseFn: parseResonanceFile, label: 'resonance' }),
    ...collectDocuments({ ...shared, subdir: 'learnings', parseFn: parseLearningFile, label: 'learning' }),
    ...collectDocuments({ ...shared, subdir: 'retrospectives', parseFn: parseRetroFile, label: 'retrospective' }),
    ...collectDocuments({ ...shared, subdir: 'distillations', parseFn: parseDistillationFile, label: 'distillation' }),
    ...collectPsiLearn(shared),
    ...collectPsiInbox(shared),
    // Last of the markdown collectors on purpose: it is the catch-all for ψ/outbox and the
    // non-memory crew trees, so every more specific parser gets first claim on a content
    // hash before this one sees it.
    ...(own ? [] : collectVaultExtraDocuments(shared)),
    ...(own ? [] : collectSecurityCorpus(shared)),
  ]);
  logSkipped(config);
  const mine = own ? documentsOfProjects(documents, own, config.repoRoot) : documents;
  // onlyFiles (#3388, a vault ingest for a space's own projects): the same real-path question for a run from one vault.
  const onlyFiles = config.onlyFiles;
  return onlyFiles ? mine.filter((doc) => onlyFiles(path.resolve(config.repoRoot, doc.source_file))) : mine;
}
