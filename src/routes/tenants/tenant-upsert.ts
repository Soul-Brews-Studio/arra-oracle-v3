import { and, ne } from 'drizzle-orm';
import { db, tenants } from '@/db/index.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import { route } from '../route.ts';
import { TenantBody, normalizeTenantId, now, sameSpaceRow, shownSpaceRow, spaceRows } from './model.ts';

export default route('POST /api/tenants', (app, path) => app.post(path, ({ body, set }) => {
  const input = body as { id: string; name?: string; status?: 'active' | 'disabled' };
  const id = normalizeTenantId(input.id)?.toLowerCase() ?? null; // a space is stored under its lowercased id (#3388)
  if (!id) {
    set.status = 400;
    return { error: 'Invalid tenant id. Use 1-128 letters, numbers, dot, underscore, colon, or dash.' };
  }
  if (isPrivateSpace(id) && currentTenantId() !== id) {
    set.status = 404;
    return { error: 'Tenant not found' };
  }
  // No status in the body keeps what the space has: a rename must not lift a disable. A new space starts active.
  const kept = spaceRows(id).some((stored) => stored.status !== 'active') ? 'disabled' as const : 'active' as const;
  const row = {
    id,
    name: input.name?.trim() || id,
    status: input.status ?? kept,
    createdAt: now(),
    updatedAt: now(),
  };
  db.insert(tenants).values(row)
    .onConflictDoUpdate({ target: tenants.id, set: { name: row.name, status: row.status, updatedAt: row.updatedAt } })
    .run();
  // The status is the space's: it is applied to every spelling an earlier build stored (`Blue` next to `blue`), so a
  // disable holds and an enable lifts it. Status only: no row is moved or deleted (#3388).
  db.update(tenants).set({ status: row.status, updatedAt: row.updatedAt }).where(and(sameSpaceRow(id), ne(tenants.id, id))).run();
  return { success: true, tenant: shownSpaceRow(spaceRows(id)) };
}, { body: TenantBody, detail: { tags: ['tenants'], summary: 'Create or update a tenant' } }));
