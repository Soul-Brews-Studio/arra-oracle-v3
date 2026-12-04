import { desc, eq } from 'drizzle-orm';
import { db, exportJobs } from '../../db/index.ts';
import { currentTenantId } from '../../middleware/tenant.ts';
import { route } from '../route.ts';

export default route('GET /api/export/history', (app, path) => app.get(path, () => {
  const selected = db.select({
    id: exportJobs.id,
    tenantId: exportJobs.tenantId,
    collection: exportJobs.collection,
    format: exportJobs.format,
    timestamp: exportJobs.timestamp,
    status: exportJobs.status,
  }).from(exportJobs);
  const tenantId = currentTenantId();
  const query = tenantId ? selected.where(eq(exportJobs.tenantId, tenantId)) : selected;
  const jobs = query.orderBy(desc(exportJobs.timestamp)).limit(50).all();
  return { jobs, total: jobs.length, limit: 50 };
}, {
  detail: {
    tags: ['export'],
    menu: { group: 'hidden' },
    summary: 'List latest export job history entries',
  },
}));
