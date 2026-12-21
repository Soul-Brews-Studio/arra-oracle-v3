import type { Database } from 'bun:sqlite';
import { privateSpaces } from '../middleware/private-spaces.ts';

/**
 * #3383: a read by path (`file=`) must not return a file only another tenant indexed. A file with no row stays
 * readable; so does one the caller owns a row for. Under all-spaces (tenantId undefined) the per-tenant check is
 * skipped, but a file owned only by private spaces is still refused.
 */
export function fileOwnedElsewhere(sqlite: Database, sourceFile: string, tenantId: string | undefined): boolean {
  const owners = (sqlite.prepare('SELECT DISTINCT tenant_id FROM oracle_documents WHERE source_file = ?')
    .all(sourceFile) as Array<{ tenant_id: string | null }>).map((r) => r.tenant_id ?? 'default');
  if (!owners.length) return false;
  if (tenantId) return !owners.includes(tenantId);
  const hidden = privateSpaces();
  return owners.every((o) => hidden.has(o));
}

export function tenantPathOwner(filePath: string): string | null {
  const parts = filePath.split(/[\\/]+/);
  const index = parts.findIndex((part, i) => part === 'tenants' && parts[i - 1] === 'ψ');
  return index >= 0 ? parts[index + 1] ?? null : null;
}
