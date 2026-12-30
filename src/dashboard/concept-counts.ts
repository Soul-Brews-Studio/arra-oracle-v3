// Concept totals for GET /api/dashboard/summary: how many distinct concepts the tenant's documents carry, and the
// ten most used. It reads the concepts column of every document, so it is the dashboard's heaviest number: on m5
// (524k documents, 2026-12-07) one pass took 1.6 s of disk reads plus seconds of JSON parsing. Counted on the
// server thread, it held every other request, the page HTML included, for 10-30 s. It runs on the count worker
// (src/db/count-worker.ts) now, through cachedDashboardConcepts. Pure on purpose: the worker imports this file and
// must not open the server's database connection.
import type { Database } from 'bun:sqlite';
import { parseConceptList } from './normalize.ts';
import { openRows } from '@/indexer/closed-notes.ts';

export interface ConceptTotals {
  total: number;
  top: Array<{ name: string; count: number }>;
  /** True until the first count finishes on the worker. */
  counting?: boolean;
}

export function countDashboardConcepts(db: Database, tenantId: string): ConceptTotals {
  const counts = new Map<string, number>();
  const rows = db.query<{ concepts: string }, [string]>(
    `SELECT concepts FROM oracle_documents WHERE tenant_id = ? AND concepts IS NOT NULL AND concepts != '[]'${openRows(db, 'oracle_documents')}`,
  );
  for (const row of rows.iterate(tenantId)) {
    for (const concept of parseConceptList(row.concepts)) counts.set(concept, (counts.get(concept) ?? 0) + 1);
  }
  const top = Array.from(counts, ([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
  return { total: counts.size, top };
}
