/**
 * The vector count a request may see (#3388). A store counts every space's vectors; a named space is told only its own:
 * the number of its documents, never more than the store holds. This is an UPPER BOUND, not an exact vector count:
 * documents not yet embedded (and a private space, which is never embedded) are counted too. No header (the default space) and an all-spaces
 * admin read keep the whole count. Counts only: no text, no ids.
 */
import { sqlite } from '@/db/index.ts';
import { DEFAULT_TENANT_ID, currentTenantId } from '@/middleware/tenant.ts';
import { openRows } from '@/indexer/closed-notes.ts';

/** The named space of this request, or undefined for the default space and an all-spaces read. */
export function namedSpace(): string | undefined {
  const tenant = currentTenantId();
  return tenant && tenant !== DEFAULT_TENANT_ID ? tenant : undefined;
}

export function spaceVectorCount(whole: number): number {
  const tenant = namedSpace();
  if (!tenant) return whole;
  try {
    const row = sqlite.prepare('SELECT COUNT(*) AS n FROM oracle_documents WHERE tenant_id = ?' + openRows(sqlite, 'oracle_documents')).get(tenant) as { n: number } | null;
    return Math.min(whole, row?.n ?? 0);
  } catch {
    return 0; // a database that cannot say reports nothing rather than the whole store
  }
}
