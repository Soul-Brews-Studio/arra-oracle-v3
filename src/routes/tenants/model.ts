import { t } from 'elysia';
import { db, tenants } from '../../db/index.ts';
import { DEFAULT_TENANT_ID } from '../../middleware/tenant.ts';

export const TenantBody = t.Object({
  id: t.String({ minLength: 1 }),
  name: t.Optional(t.String()),
  status: t.Optional(t.Union([t.Literal('active'), t.Literal('disabled')])),
});
const TENANT_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;

export function now() { return Date.now(); }

export function normalizeTenantId(value: string): string | null {
  const id = value.trim();
  return TENANT_ID_PATTERN.test(id) ? id : null;
}

export function ensureDefaultTenant() {
  db.insert(tenants).values({
    id: DEFAULT_TENANT_ID,
    name: 'Default tenant',
    status: 'active',
    createdAt: now(),
    updatedAt: now(),
  }).onConflictDoNothing().run();
}
