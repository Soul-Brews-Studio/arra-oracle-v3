import { t } from 'elysia';
import { eq } from 'drizzle-orm';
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

/** The default tenant row, created once. GET /api/tenants calls this on every list: it used to run the INSERT ... ON
 *  CONFLICT DO NOTHING each time, a write on a read that the audit log recorded on every Studio page load. */
export function ensureDefaultTenant() {
  if (db.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, DEFAULT_TENANT_ID)).get()) return;
  db.insert(tenants).values({
    id: DEFAULT_TENANT_ID,
    name: 'Default tenant',
    status: 'active',
    createdAt: now(),
    updatedAt: now(),
  }).onConflictDoNothing().run();
}
