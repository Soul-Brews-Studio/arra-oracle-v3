/** Shared schemas and tenant filters for the /api/doc routes. */
import { t } from 'elysia';
import { and, eq, notInArray, sql } from 'drizzle-orm';
import { oracleDocuments } from '@/db/index.ts';
import { readTenantId } from '@/middleware/tenant.ts';
import { notPrivateSql, privateSpaces } from '@/middleware/private-spaces.ts';

// Body schemas for PATCH/POST.
export const PatchDocBody = t.Object({
  content: t.Optional(t.String()),
  concepts: t.Optional(t.Array(t.String())),
  title: t.Optional(t.String()),
});

export const PostDocBody = t.Object({
  id: t.Optional(t.String()),
  type: t.String(),
  content: t.String(),
  concepts: t.Optional(t.Array(t.String())),
  source_file: t.Optional(t.String()),
  project: t.Optional(t.String()),
});

// No tenant header = the default tenant (#3313): a doc id never reaches another tenant's note by leaving the header off.
export function tenantFilter(alias = 'd'): { clause: string; params: string[] } {
  const tenantId = readTenantId();
  return tenantId ? { clause: `AND lower(${alias}.tenant_id) = ?`, params: [tenantId.toLowerCase()] } : notPrivateSql(alias); // by id: any stored case of the space (#3388)
}

export function docWhere(id: string) {
  const tenantId = readTenantId();
  return tenantId
    ? and(eq(oracleDocuments.id, id), eq(sql`lower(${oracleDocuments.tenantId})`, tenantId.toLowerCase()))
    : (privateSpaces().size ? and(eq(oracleDocuments.id, id), notInArray(sql`lower(${oracleDocuments.tenantId})`, [...privateSpaces()])) : eq(oracleDocuments.id, id));
}
