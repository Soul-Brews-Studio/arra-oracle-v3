/**
 * One run, one winner per id. Two documents of a run can carry the same id (a learning whose frontmatter
 * `id:` was copied into another vault, the same file reached by two roots). The collectors and the discovery
 * walk are sorted, so the first document in the list is the one first by sorted path: it is kept, the rest
 * are skipped and counted, and the same tree gives the same rows on every run.
 */

import type { OracleDocument } from '../types.ts';

export interface DuplicateIdReport {
  documents: OracleDocument[];
  /** Documents dropped because an earlier document of the run had their id. */
  skipped: number;
  /** A few `id (kept source, skipped source)` samples for the log line. */
  samples: string[];
}

export function dropDuplicateIds(documents: OracleDocument[]): DuplicateIdReport {
  const first = new Map<string, string>();
  const kept: OracleDocument[] = [];
  const samples: string[] = [];
  let skipped = 0;
  for (const doc of documents) {
    const winner = first.get(doc.id);
    if (winner === undefined) {
      first.set(doc.id, doc.source_file);
      kept.push(doc);
      continue;
    }
    skipped++;
    if (samples.length < 3 && winner !== doc.source_file) samples.push(`${doc.id} (kept ${winner}, skipped ${doc.source_file})`);
  }
  return { documents: kept, skipped, samples };
}

/** dropDuplicateIds plus the one warning line a run prints. */
export function dropDuplicateIdsLogged(documents: OracleDocument[]): OracleDocument[] {
  const report = dropDuplicateIds(documents);
  if (report.skipped > 0) {
    console.warn(`[Indexer] duplicate ids in one run: ${report.skipped} document(s) skipped, the first by sorted path won${report.samples.length ? `; e.g. ${report.samples.join('; ')}` : ''}`);
  }
  return report.documents;
}
