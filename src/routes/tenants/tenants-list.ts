import { db, tenants } from '@/db/index.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { route } from '../route.ts';
import { ensureDefaultTenant } from './model.ts';

export default route('GET /api/tenants', (app, path) => app.get(path, () => {
  ensureDefaultTenant();
  const rows = db.select().from(tenants).all().filter((row) => !isPrivateSpace(row.id)); // a private space is never listed (#3374)
  // A disable follows the space (#3388): no stored spelling of its id shows `active` while another one is disabled.
  const off = new Set(rows.filter((row) => row.status !== 'active').map((row) => canonicalSpaceId(row.id)));
  const data = rows.map((row) => (off.has(canonicalSpaceId(row.id)) && row.status === 'active' ? { ...row, status: 'disabled' } : row));
  return { tenants: data, count: data.length };
}, { detail: { tags: ['tenants'], summary: 'List tenants' } }));
