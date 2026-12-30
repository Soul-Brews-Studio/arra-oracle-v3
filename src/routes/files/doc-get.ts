import { sqlite } from '@/db/index.ts';
import { FTS_BY_ID } from '@/search/fts-lookup.ts';
import { docParams } from './model.ts';
import { tenantFilter } from './doc-model.ts';
import { allSpacesActive } from '@/middleware/tenant.ts';
import { allSpacesDenied } from '@/middleware/all-spaces.ts';
import { route } from '../route.ts';
import { openRows } from '@/indexer/closed-notes.ts';

export default route('GET /api/doc/:id', (app, path) => app.get(
  path,
  ({ params, set, request }) => {
    // All spaces (Studio's Everything): a Feed card from any space opens; same credential gate as /api/list (#3299).
    const denied = allSpacesActive() ? allSpacesDenied(request.headers) : null;
    if (denied) { set.status = 403; return { success: false, error: denied }; }
    try {
      const filter = tenantFilter('d');
      const row = sqlite
        .prepare(
          `
      SELECT d.id, d.tenant_id, d.type, d.source_file, d.concepts, d.project, f.content
      FROM oracle_documents d
      JOIN ${FTS_BY_ID} f ON d.id = f.id
      WHERE d.id = ? ${filter.clause}${openRows(sqlite)}
    `,
        )
        .get(params.id, ...filter.params) as any;

      if (!row) {
        set.status = 404;
        return { error: 'Document not found' };
      }

      return {
        id: row.id,
        ...(allSpacesActive() ? { tenant: row.tenant_id } : {}),
        type: row.type,
        content: row.content,
        source_file: row.source_file,
        concepts: JSON.parse(row.concepts || '[]'),
        project: row.project,
      };
    } catch (e: any) {
      set.status = 500;
      return { error: e.message };
    }
  },
  {
    params: docParams,
    detail: {
      tags: ['files'],
      menu: { group: 'hidden' },
      summary: 'Get one oracle document by id',
    },
  },
));
