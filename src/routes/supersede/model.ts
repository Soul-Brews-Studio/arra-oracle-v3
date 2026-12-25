/**
 * TypeBox schemas for supersede routes.
 */

import { and, eq } from 'drizzle-orm';
import { t } from 'elysia';
import { db, oracleDocuments } from '@/db/index.ts';
import { activeTenantId } from '@/middleware/tenant.ts';
import type { OracleSupersededInput } from '@/tools/types.ts';
import { openRow } from '@/indexer/closed-notes.ts';

export const SupersedeQuery = t.Object({
  project: t.Optional(t.String()),
  limit: t.Optional(t.String()),
  offset: t.Optional(t.String()),
});

export const SupersedeBody = t.Object({
  old_path: t.Optional(t.String({ minLength: 1 })),
  old_id: t.Optional(t.String()),
  old_title: t.Optional(t.String()),
  old_type: t.Optional(t.String()),
  new_path: t.Optional(t.String()),
  new_id: t.Optional(t.String()),
  new_title: t.Optional(t.String()),
  reason: t.Optional(t.String()),
  superseded_by: t.Optional(t.String()),
  project: t.Optional(t.String()),
});

export const SupersedeDocumentBody = t.Object({
  oldId: t.String({ minLength: 1 }),
  newId: t.String({ minLength: 1 }),
  reason: t.Optional(t.String()),
});

function documentInActiveTenant(id: string): boolean {
  return Boolean(db.select({ id: oracleDocuments.id }).from(oracleDocuments)
    .where(and(eq(oracleDocuments.id, id), eq(oracleDocuments.tenantId, activeTenantId()), openRow(db))).get());
}

export function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return value.trim() || null;
}

export function tenantDocumentError(input: OracleSupersededInput): string | null {
  const { oldId, newId } = input as { oldId?: unknown; newId?: unknown };
  const cleanOldId = cleanString(oldId);
  const cleanNewId = cleanString(newId);
  if (cleanOldId && !documentInActiveTenant(cleanOldId)) return `Old document not found: ${cleanOldId}`;
  if (cleanNewId && !documentInActiveTenant(cleanNewId)) return `New document not found: ${cleanNewId}`;
  return null;
}
