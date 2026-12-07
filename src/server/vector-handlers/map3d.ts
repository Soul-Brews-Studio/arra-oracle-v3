// GET /api/map3d: the DB/FTS-backed globe, built and cached off the server thread (src/db/cached-inventory.ts) and
// sent as the JSON text it already is, so 25 MB is not parsed and serialized again on every request. One tenant: with
// no tenant the rows had no index to walk (a sort of all 530k documents); `default` walks idx_documents_tenant_indexed.
import { documentInventory, map3dBody } from '../../db/cached-inventory.ts';
import { withTotal } from '../../db/map3d-body.ts';
import { activeTenantId } from '../../middleware/tenant.ts';

export async function handleMap3d(_model?: string): Promise<Response> {
  const tenant = activeTenantId();
  const [body, inventory] = await Promise.all([map3dBody(tenant), documentInventory(tenant)]);
  return new Response(withTotal(body, inventory.ftsIndexed ?? inventory.total), {
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}
