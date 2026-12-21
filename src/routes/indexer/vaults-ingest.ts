import { t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db, tenants } from '@/db/index.ts';
import { startIngest } from '@/indexer/vault-ingest.ts';
import { currentTenantId, DEFAULT_TENANT_ID } from '@/middleware/tenant.ts';
import { ensureDefaultTenant, normalizeTenantId } from '../tenants/model.ts';
import { route } from '../route.ts';
import { scanRoots } from './vaults.ts';

/**
 * Ingest the own notes of the vaults picked on the ψ Vaults page, into one space. The picks are project names the scan
 * found under this server's roots (never a path from the caller). Runs in the background: poll GET /api/indexer/vaults/ingest/:id.
 * Guarded like the other indexer write routes (the API key); one ingest at a time (409).
 */
export default route('POST /api/indexer/vaults/ingest', (app, path) => app.post(path, async ({ body, set }) => {
  const asked = body.space?.trim() || currentTenantId() || DEFAULT_TENANT_ID;
  const space = normalizeTenantId(asked);
  if (!space) { set.status = 400; return { ok: false, error: `Not a valid space name: ${asked}` }; }
  ensureDefaultTenant();
  const row = db.select().from(tenants).where(eq(tenants.id, space)).get();
  if (!row || row.status !== 'active') { set.status = 400; return { ok: false, error: `Unknown space: ${space}` }; }

  const started = await startIngest({ projects: body.projects, space, roots: scanRoots(), tenant: space === DEFAULT_TENANT_ID ? undefined : space });
  if (!started.ok) { set.status = started.status; const { status: _s, ...rest } = started; return rest; }
  return { ok: true, job: started.job };
}, {
  body: t.Object({ projects: t.Array(t.String(), { maxItems: 2000 }), space: t.Optional(t.String()) }),
  detail: { tags: ['indexer'], menu: { group: 'hidden' }, summary: 'Ingest the own notes of picked vaults (by project name) into a space, as a background job' },
}));
