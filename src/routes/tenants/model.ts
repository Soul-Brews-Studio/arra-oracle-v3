import { t } from 'elysia';
import { eq, sql } from 'drizzle-orm';
import { db, tenants } from '@/db/index.ts';
import { DEFAULT_TENANT_ID } from '@/middleware/tenant.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';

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

/** The space is this row's, whatever case an earlier build stored its id in (#3388). */
export const sameSpaceRow = (id: string) => sql`lower(${tenants.id}) = ${canonicalSpaceId(id)}`;

/** Every stored row of a space, the lowercased id first. An earlier build could leave `Blue` next to `blue`; no row is moved. */
export function spaceRows(id: string) {
  const canonical = canonicalSpaceId(id);
  const rank = (rowId: string) => (rowId === canonical ? '' : rowId);
  return db.select().from(tenants).where(sameSpaceRow(id)).all().sort((a, b) => (rank(a.id) < rank(b.id) ? -1 : rank(a.id) > rank(b.id) ? 1 : 0));
}

type Row = ReturnType<typeof spaceRows>[number];

/** A refusal follows the space: it is active only when it has a row and NO stored spelling of its id is disabled. */
export const spaceIsActive = (rows: Row[]): boolean => rows.length > 0 && rows.every((row) => row.status === 'active');

/** The row a caller is shown for a space: the lowercased one where there is one, never `active` while a spelling is disabled. */
export function shownSpaceRow(rows: Row[]): Row | undefined {
  return rows[0] && { ...rows[0], status: spaceIsActive(rows) ? rows[0].status : 'disabled' };
}
