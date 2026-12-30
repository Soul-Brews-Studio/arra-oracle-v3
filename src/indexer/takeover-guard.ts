/**
 * The takeover guard: an upsert must not change which file or project an existing id belongs to.
 *
 * A retro id used to be retro_<basename>_<i>, so the copy of a note in another vault silently took over the
 * first vault's row (4,371 rows in a rehearsal). Ids now carry the path, but any id can still collide (a
 * frontmatter `id:`, two root-level vaults). Such a document is skipped, counted, and reported once per run;
 * re-keying the rows already in a database is a later step, not this guard's job.
 */

import { Database } from 'bun:sqlite';
import type { OracleDocument } from '../types.ts';

export interface ExistingRow { sourceFile: string | null; project: string | null; tenantId: string | null }

/** source_file, project and tenant of the rows among `ids` that already exist (looked up 500 at a time). */
export function existingRowsById(sqlite: Database, ids: string[]): Map<string, ExistingRow> {
  const found = new Map<string, ExistingRow>();
  for (let i = 0; i < ids.length; i += 500) {
    const batch = ids.slice(i, i + 500);
    if (batch.length === 0) continue;
    const rows = sqlite.query(`SELECT id, source_file, project, tenant_id FROM oracle_documents WHERE id IN (${batch.map(() => '?').join(',')})`).all(...batch) as Array<{ id: string; source_file: string | null; project: string | null; tenant_id: string | null }>;
    for (const row of rows) found.set(row.id, { sourceFile: row.source_file, project: row.project, tenantId: row.tenant_id });
  }
  return found;
}

export interface TakeoverResult {
  accepted: OracleDocument[];
  /** Documents refused because their id belongs to another source_file, project or tenant. */
  refused: number;
  samples: string[];
}

/** The project the writer would store: the document's, else the run's, lowercased (write-doc.ts). */
const storedProject = (doc: OracleDocument, runProject: string | null) => (doc.project || runProject)?.toLowerCase() ?? null;

/** `tenantId` is the writing tenant: an id held by another tenant is a takeover too (#3328), since the upsert would move
 *  that tenant's row to the writer. Plugin ids (plugin_<name>_<id>) and their source files are the same in every tenant. */
export function refuseTakeovers(documents: OracleDocument[], existing: Map<string, ExistingRow>, runProject: string | null, tenantId?: string): TakeoverResult {
  const accepted: OracleDocument[] = [];
  const samples: string[] = [];
  let refused = 0;
  for (const doc of documents) {
    const row = existing.get(doc.id);
    // A NULL on the existing row is a gap, not a claim: filling it in is an update, not a takeover.
    const otherFile = row?.sourceFile != null && row.sourceFile !== doc.source_file;
    const otherProject = row?.project != null && row.project !== storedProject(doc, runProject);
    const otherTenant = tenantId !== undefined && row?.tenantId != null && row.tenantId !== tenantId;
    if (!row || (!otherFile && !otherProject && !otherTenant)) { accepted.push(doc); continue; }
    refused++;
    if (samples.length < 3) samples.push(otherTenant ? `${doc.id} (row is in another tenant)` : `${doc.id} (row is ${row.sourceFile}, document is ${doc.source_file})`);
  }
  return { accepted, refused, samples };
}

export function logTakeovers(result: TakeoverResult): void {
  if (result.refused === 0) return;
  console.warn(`[Indexer] id takeover refused: ${result.refused} document(s) skipped, their id already belongs to another source_file, project or tenant; the existing rows are unchanged; e.g. ${result.samples.join('; ')}`);
}
