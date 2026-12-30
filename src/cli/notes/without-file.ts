/**
 * Notes that no file here holds: stored with POST /api/doc, brought in with `arra-cli import`, or their file is gone. An index built again from the files
 * does not have them, and for most of them `oracle.db` is the only copy. By space, for the dry run of the move. Reads only.
 */
import type { Database } from 'bun:sqlite';
import { byIndexRun, type IdRow } from '@/indexer/index-copy.ts';
import { filesOfRow, projectPlaces, sourceReader } from '@/indexer/row-source.ts';

export function withoutFile(sqlite: Database, root: string, vaultRoot: string | null): Array<{ space: string; n: number }> {
  const hasFile = sourceReader(sqlite), places = [root, vaultRoot, ...projectPlaces(root)], notes = new Map<string, Set<string>>(); // a page of a hub and a mined folder have one too, elsewhere
  for (const row of sqlite.query("SELECT id, source_file, lower(COALESCE(tenant_id, 'default')) AS tenant_id, created_by, project FROM oracle_documents").all() as Array<IdRow & { project: string | null }>) {
    if (hasFile(row, filesOfRow(row, places), () => false)) continue;
    // One note, however many rows: a long one has a row for each part, and an index run makes one for each section of a file.
    const note = byIndexRun(row.created_by) ? row.source_file : row.id.replace(/__chunk_\d+$/, '');
    notes.set(row.tenant_id!, (notes.get(row.tenant_id!) ?? new Set()).add(note));
  }
  return [...notes].map(([space, all]) => ({ space, n: all.size })).sort((a, b) => a.space.localeCompare(b.space));
}
